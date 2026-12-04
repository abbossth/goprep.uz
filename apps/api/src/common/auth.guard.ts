import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { RedisService } from './redis.service.js';

export interface AuthUserPayload {
  userId: string;
  email: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
}

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Array<AuthUserPayload['role']>) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUserPayload => {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUserPayload }>();
    if (!req.user) {
      throw new UnauthorizedException('Authentication required');
    }
    return req.user;
  },
);

const MIN_JWT_SECRET_LENGTH = 32;

/**
 * Returns the configured JWT secret, refusing to run with a missing, short or placeholder value.
 * There is deliberately no fallback: a public default secret would let anyone mint ADMIN tokens.
 */
export function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < MIN_JWT_SECRET_LENGTH || secret.startsWith('replace_with')) {
    throw new Error(
      `JWT_SECRET must be set to a random value of at least ${MIN_JWT_SECRET_LENGTH} characters ` +
        '(e.g. `openssl rand -hex 32`).',
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signApiJwt(payload: AuthUserPayload): Promise<string> {
  return new SignJWT({
    email: payload.email,
    role: payload.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getJwtSecret());
}

export async function verifyApiJwt(token: string): Promise<AuthUserPayload> {
  const { payload } = await jwtVerify(token, getJwtSecret());
  if (!payload.sub || typeof payload.email !== 'string' || typeof payload.role !== 'string') {
    throw new UnauthorizedException('Invalid token payload');
  }
  return {
    userId: payload.sub,
    email: payload.email,
    role: payload.role as AuthUserPayload['role'],
  };
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUserPayload }>();
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
      throw new UnauthorizedException('Missing Bearer token');
    }
    try {
      req.user = await verifyApiJwt(token);
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Array<AuthUserPayload['role']>>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUserPayload }>();
    if (!req.user || !required.includes(req.user.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return true;
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUserPayload }>();
    const identity = req.user?.userId ?? req.ip ?? 'anon';
    const key = `rl:${req.method}:${req.path}:${identity}`;
    try {
      const allowed = await this.redis.checkRateLimit(key, 60, 60);
      if (!allowed) {
        throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
      }
      return true;
    } catch (err) {
      if (err instanceof HttpException) throw err;
      // Fail-open if Redis is temporarily unreachable for rate-limit telemetry
      return true;
    }
  }
}
