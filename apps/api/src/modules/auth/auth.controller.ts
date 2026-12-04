import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Logger,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  CSRF_COOKIE_NAME,
  CurrentUser,
  JwtAuthGuard,
  SESSION_COOKIE_NAME,
  parseCookieHeader,
  signApiJwt,
  type AuthUserPayload,
} from '../../common/auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';
import { RedisService } from '../../common/redis.service.js';
import { EmailService } from './email.transport.js';
import { renderResetEmail, renderVerifyEmail } from './email.templates.js';

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  name: z.string().min(2).max(80),
  locale: z.enum(['uz', 'ru', 'en']).default('uz'),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const TelegramAuthSchema = z.object({
  id: z.number().int(),
  first_name: z.string(),
  last_name: z.string().optional(),
  username: z.string().optional(),
  photo_url: z.string().optional(),
  auth_date: z.number().int(),
  hash: z.string(),
});

const ForgotPasswordSchema = z.object({
  email: z.string().email(),
});

const ResetPasswordSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8).max(128),
});

const VerifyEmailSchema = z.object({
  token: z.string().min(16),
});

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

function isCookieSecure(): boolean {
  return process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production';
}

function getApiPrefix(): string {
  const prefix = (process.env.API_PREFIX ?? '').replace(/^\/+|\/+$/g, '');
  return prefix ? `/${prefix}` : '';
}

function getAppBaseUrl(): string {
  return (process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(
    /\/$/,
    '',
  );
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly emailTransport: EmailService,
  ) {}

  private async enforceAuthRateLimit(ip: string, email: string, action: string): Promise<void> {
    try {
      const [ipOk, emailOk] = await Promise.all([
        this.redis.checkRateLimit(`rl:auth:${action}:ip:${ip}`, 20, 300),
        this.redis.checkRateLimit(`rl:auth:${action}:email:${email}`, 10, 300),
      ]);
      if (!ipOk || !emailOk) {
        throw new HttpException(
          'Too many authentication attempts. Please wait a few minutes.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    } catch (err) {
      if (err instanceof HttpException) throw err;
    }
  }

  private async issueSessionAndCookies(
    user: { id: string; email: string; role: 'STUDENT' | 'TEACHER' | 'ADMIN' },
    req: Request,
    res: Response,
  ): Promise<{ token: string; csrfToken: string }> {
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const sessionToken = randomBytes(24).toString('hex');
    const session = await this.prisma.client.session.create({
      data: {
        userId: user.id,
        token: sessionToken,
        expiresAt,
        ipAddress: req.ip ?? null,
        userAgent: req.header('user-agent')?.slice(0, 250) ?? null,
      },
    });

    const jwt = await signApiJwt({
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionId: session.id,
    });
    const csrfToken = randomBytes(24).toString('hex');
    const secure = isCookieSecure();

    res.cookie(SESSION_COOKIE_NAME, jwt, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return { token: jwt, csrfToken };
  }

  @Get('providers')
  getProviders() {
    return {
      googleEnabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      telegramEnabled: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME),
      telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME || null,
    };
  }

  @Get('csrf')
  getCsrf(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const cookies = parseCookieHeader(req.headers.cookie);
    const existing = cookies[CSRF_COOKIE_NAME];
    if (existing) return { csrfToken: existing };
    const csrfToken = randomBytes(24).toString('hex');
    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      secure: isCookieSecure(),
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    return { csrfToken };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@CurrentUser() authUser: AuthUserPayload) {
    const user = await this.prisma.client.user.findUnique({
      where: { id: authUser.userId },
      include: { profile: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    return {
      user: {
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        name: user.name,
        role: user.role,
        profile: user.profile,
      },
    };
  }

  @Post('register')
  async register(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const { email, password, name, locale } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();
    await this.enforceAuthRateLimit(req.ip ?? 'anon', normalizedEmail, 'register');

    const existing = await this.prisma.client.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new BadRequestException('An account with this email already exists');
    }

    const user = await this.prisma.client.user.create({
      data: {
        email: normalizedEmail,
        name: name.trim(),
        accounts: {
          create: {
            providerId: 'credential',
            accountId: normalizedEmail,
            password: hashPassword(password),
          },
        },
        profile: {
          create: {
            locale,
            targetBand: 7.0,
          },
        },
      },
      include: { profile: true },
    });

    const verifyRaw = randomBytes(24).toString('hex');
    await this.prisma.client.verification.create({
      data: {
        identifier: `verify:${user.email}`,
        value: hashToken(verifyRaw),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    // The account already exists at this point: a mail outage must not turn a successful
    // sign-up into an error. The user can request a new link later.
    const verifyEmail = renderVerifyEmail(
      locale,
      `${getAppBaseUrl()}/${locale}/auth?verifyToken=${verifyRaw}`,
    );
    await this.emailTransport
      .send({ to: user.email, ...verifyEmail, idempotencyKey: `verify-${user.id}` })
      .catch((err: unknown) => {
        this.logger.error(
          `Verification email failed for user ${user.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      });

    const { token } = await this.issueSessionAndCookies(user, req, res);

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        name: user.name,
        role: user.role,
        profile: user.profile,
      },
    };
  }

  @Post('login')
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const normalizedEmail = parsed.data.email.toLowerCase().trim();
    await this.enforceAuthRateLimit(req.ip ?? 'anon', normalizedEmail, 'login');

    const user = await this.prisma.client.user.findUnique({
      where: { email: normalizedEmail },
      include: { accounts: true, profile: true },
    });

    const credentialAccount = user?.accounts.find((a) => a.providerId === 'credential');
    if (
      !user ||
      !credentialAccount?.password ||
      !verifyPassword(parsed.data.password, credentialAccount.password)
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const { token } = await this.issueSessionAndCookies(user, req, res);

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        name: user.name,
        role: user.role,
        profile: user.profile,
      },
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  async logout(@CurrentUser() user: AuthUserPayload, @Res({ passthrough: true }) res: Response) {
    if (user.sessionId) {
      await this.prisma.client.session
        .delete({ where: { id: user.sessionId } })
        .catch(() => undefined);
    }
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
    return { loggedOut: true };
  }

  @Get('google')
  googleRedirect(@Query('locale') locale = 'uz', @Res() res: Response) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
      throw new ServiceUnavailableException('Google OAuth is not configured');
    }
    const safeLocale = ['uz', 'ru', 'en'].includes(locale) ? locale : 'uz';
    const state = `${safeLocale}:${randomBytes(16).toString('hex')}`;
    res.cookie('goprep_oauth_state', state, {
      httpOnly: true,
      secure: isCookieSecure(),
      sameSite: 'lax',
      path: '/',
      maxAge: 600_000,
    });

    const redirectUri = `${getAppBaseUrl()}${getApiPrefix()}/auth/google/callback`;
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    res.redirect(url.toString());
  }

  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new ServiceUnavailableException('Google OAuth is not configured');
    }
    const cookies = parseCookieHeader(req.headers.cookie);
    if (!code || !state || cookies.goprep_oauth_state !== state) {
      throw new UnauthorizedException('Invalid OAuth state');
    }
    res.clearCookie('goprep_oauth_state', { path: '/' });
    const locale = ['uz', 'ru', 'en'].includes(state.split(':')[0] || '')
      ? state.split(':')[0]!
      : 'uz';

    const redirectUri = `${getAppBaseUrl()}${getApiPrefix()}/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      throw new UnauthorizedException('Failed to exchange Google OAuth code');
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!profileRes.ok) {
      throw new UnauthorizedException('Failed to fetch Google user profile');
    }
    const profile = (await profileRes.json()) as {
      sub: string;
      email: string;
      name?: string;
      picture?: string;
    };

    const normalizedEmail = profile.email.toLowerCase().trim();
    const user = await this.prisma.client.user.upsert({
      where: { email: normalizedEmail },
      update: {
        emailVerified: true,
        image: profile.picture ?? undefined,
      },
      create: {
        email: normalizedEmail,
        emailVerified: true,
        name: profile.name || normalizedEmail.split('@')[0] || 'Student',
        image: profile.picture,
        accounts: {
          create: {
            providerId: 'google',
            accountId: profile.sub,
          },
        },
        profile: {
          create: { locale, targetBand: 7.0 },
        },
      },
      include: { profile: true },
    });

    await this.issueSessionAndCookies(user, req, res);
    const dest = user.profile?.onboardingDone ? `/${locale}/dashboard` : `/${locale}/onboarding`;
    res.redirect(`${getAppBaseUrl()}${dest}`);
  }

  @Post('telegram')
  async telegramLogin(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = TelegramAuthSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      throw new ServiceUnavailableException(
        'Telegram Login Widget is not configured (missing TELEGRAM_BOT_TOKEN)',
      );
    }

    const { hash, ...fields } = parsed.data;
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec - fields.auth_date > 86_400) {
      throw new UnauthorizedException('Telegram auth payload expired');
    }

    const dataCheckString = Object.entries(fields)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = createHash('sha256').update(botToken).digest();
    const expectedHash = createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    if (!timingSafeEqual(Buffer.from(expectedHash, 'hex'), Buffer.from(hash, 'hex'))) {
      throw new UnauthorizedException('Invalid Telegram signature');
    }

    const telegramId = String(fields.id);
    const fullName = [fields.first_name, fields.last_name].filter(Boolean).join(' ');
    const syntheticEmail = `tg_${telegramId}@telegram.goprep.uz`;

    const user = await this.prisma.client.user.upsert({
      where: { telegramId },
      update: { name: fullName, image: fields.photo_url },
      create: {
        telegramId,
        email: syntheticEmail,
        name: fullName,
        image: fields.photo_url,
        profile: { create: { locale: 'uz', targetBand: 7.0 } },
      },
      include: { profile: true },
    });

    const { token } = await this.issueSessionAndCookies(user, req, res);

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        name: user.name,
        role: user.role,
        profile: user.profile,
      },
    };
  }

  @Post('forgot-password')
  async forgotPassword(@Body() body: unknown, @Req() req: Request) {
    const parsed = ForgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const email = parsed.data.email.toLowerCase().trim();
    await this.enforceAuthRateLimit(req.ip ?? 'anon', email, 'forgot');

    const user = await this.prisma.client.user.findUnique({
      where: { email },
      include: { profile: true },
    });
    if (user) {
      const rawToken = randomBytes(24).toString('hex');
      await this.prisma.client.verification.create({
        data: {
          identifier: `reset:${email}`,
          value: hashToken(rawToken),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      });
      const locale = user.profile?.locale || 'uz';
      const resetEmail = renderResetEmail(
        locale,
        `${getAppBaseUrl()}/${locale}/auth?resetToken=${rawToken}`,
      );
      // Same response whether or not the mail went out, so the endpoint never reveals
      // which addresses have accounts; failures are logged for the operator instead.
      await this.emailTransport
        .send({ to: email, ...resetEmail, idempotencyKey: `reset-${user.id}-${rawToken.slice(0, 16)}` })
        .catch((err: unknown) => {
          this.logger.error(
            `Password reset email failed for user ${user.id}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }
    return { sent: true };
  }

  @Post('reset-password')
  async resetPassword(@Body() body: unknown) {
    const parsed = ResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const tokenHash = hashToken(parsed.data.token);
    const record = await this.prisma.client.verification.findFirst({
      where: {
        identifier: { startsWith: 'reset:' },
        value: tokenHash,
        expiresAt: { gt: new Date() },
      },
    });
    if (!record) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const email = record.identifier.replace(/^reset:/, '');
    const user = await this.prisma.client.user.findUnique({ where: { email } });
    if (!user) throw new BadRequestException('Account not found');

    const hashedPassword = hashPassword(parsed.data.newPassword);
    await this.prisma.client.$transaction([
      this.prisma.client.account.upsert({
        where: { providerId_accountId: { providerId: 'credential', accountId: email } },
        update: { password: hashedPassword },
        create: {
          userId: user.id,
          providerId: 'credential',
          accountId: email,
          password: hashedPassword,
        },
      }),
      this.prisma.client.session.deleteMany({ where: { userId: user.id } }),
      this.prisma.client.verification.deleteMany({ where: { identifier: record.identifier } }),
    ]);

    return { reset: true };
  }

  @Post('verify-email')
  async verifyEmail(@Body() body: unknown) {
    const parsed = VerifyEmailSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const tokenHash = hashToken(parsed.data.token);
    const record = await this.prisma.client.verification.findFirst({
      where: {
        identifier: { startsWith: 'verify:' },
        value: tokenHash,
        expiresAt: { gt: new Date() },
      },
    });
    if (!record) {
      throw new BadRequestException('Invalid or expired verification token');
    }
    const email = record.identifier.replace(/^verify:/, '');
    await this.prisma.client.$transaction([
      this.prisma.client.user.update({
        where: { email },
        data: { emailVerified: true },
      }),
      this.prisma.client.verification.deleteMany({ where: { identifier: record.identifier } }),
    ]);
    return { verified: true };
  }
}
