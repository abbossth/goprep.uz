import { BadRequestException, Body, Controller, Post, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma.service.js';
import { signApiJwt } from '../../common/auth.guard.js';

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

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('register')
  async register(@Body() body: unknown) {
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const { email, password, name, locale } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();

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

    const token = await signApiJwt({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        profile: user.profile,
      },
    };
  }

  @Post('login')
  async login(@Body() body: unknown) {
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const normalizedEmail = parsed.data.email.toLowerCase().trim();

    const user = await this.prisma.client.user.findUnique({
      where: { email: normalizedEmail },
      include: { accounts: true, profile: true },
    });

    const credentialAccount = user?.accounts.find((a) => a.providerId === 'credential');
    if (!user || !credentialAccount?.password || !verifyPassword(parsed.data.password, credentialAccount.password)) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const token = await signApiJwt({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        profile: user.profile,
      },
    };
  }

  @Post('telegram')
  async telegramLogin(@Body() body: unknown) {
    const parsed = TelegramAuthSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      throw new BadRequestException('Telegram Login Widget is not configured (missing TELEGRAM_BOT_TOKEN)');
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

    const token = await signApiJwt({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        profile: user.profile,
      },
    };
  }
}
