import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { timingSafeEqual } from 'node:crypto';
import { PrismaService } from './prisma.service.js';
import { RedisService } from './redis.service.js';

export const SESSION_COOKIE_NAME = 'goprep_session';
export const CSRF_COOKIE_NAME = 'goprep_csrf';

export interface AuthUserPayload {
  userId: string;
  email: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  sessionId?: string;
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

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export async function signApiJwt(payload: AuthUserPayload): Promise<string> {
  const builder = new SignJWT({
    email: payload.email,
    role: payload.role,
    ...(payload.sessionId ? { sid: payload.sessionId } : {}),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime('7d');

  if (payload.sessionId) {
    builder.setJti(payload.sessionId);
  }

  return builder.sign(getJwtSecret());
}

export async function verifyApiJwt(token: string): Promise<AuthUserPayload> {
  const { payload } = await jwtVerify(token, getJwtSecret());
  if (!payload.sub || typeof payload.email !== 'string' || typeof payload.role !== 'string') {
    throw new UnauthorizedException('Invalid token payload');
  }
  const sessionId =
    typeof payload.jti === 'string'
      ? payload.jti
      : typeof payload.sid === 'string'
        ? payload.sid
        : undefined;
  return {
    userId: payload.sub,
    email: payload.email,
    role: payload.role as AuthUserPayload['role'],
    sessionId,
  };
}

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

function verifyCsrfTokens(
  cookieToken: string | undefined,
  headerToken: string | undefined,
): boolean {
  if (!cookieToken || !headerToken) return false;
  const a = Buffer.from(cookieToken);
  const b = Buffer.from(headerToken);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(@Optional() private readonly prisma?: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUserPayload }>();
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || null;
    const token = bearerToken || cookieToken;

    if (!token) {
      throw new UnauthorizedException('Missing authentication token');
    }

    // Enforce double-submit CSRF when authenticated via ambient browser cookie on state-changing routes.
    if (!bearerToken && cookieToken && MUTATING_METHODS.has(req.method.toUpperCase())) {
      const csrfHeader = req.header('x-csrf-token');
      if (!verifyCsrfTokens(cookies[CSRF_COOKIE_NAME], csrfHeader)) {
        throw new ForbiddenException('Invalid CSRF token');
      }
    }

    let decoded: AuthUserPayload;
    try {
      decoded = await verifyApiJwt(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    // Check Session revocation if token carries a sessionId and Prisma is injected.
    if (decoded.sessionId && this.prisma) {
      const session = await this.prisma.client.session.findUnique({
        where: { id: decoded.sessionId },
        select: { expiresAt: true, userId: true, user: { select: { role: true } } },
      });
      if (!session || session.userId !== decoded.userId || session.expiresAt <= new Date()) {
        throw new UnauthorizedException('Session has been revoked or expired');
      }
      // The role in the token can be up to a week old; promotions and demotions apply at once.
      decoded = { ...decoded, role: session.user.role };
    }

    req.user = decoded;
    return true;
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
      return true;
    }
  }
}
