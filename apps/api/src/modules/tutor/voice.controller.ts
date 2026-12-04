import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  buildUstozLivePrompt,
  daysBetweenKeys,
  getUtcWeekKey,
  STUDY_TZ_OFFSET_MINUTES,
  isAiFakeEnabled,
  setMoodToolDeclaration,
  studyDayKey,
  TUTOR_PERSONAS,
  USTOZ_VOICES,
  type TutorPersona,
} from '@goprep/shared';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  CurrentUser,
  JwtAuthGuard,
  RateLimitGuard,
  type AuthUserPayload,
} from '../../common/auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';
import { AiProvider } from '../../common/ai.provider.js';
import { assertPersonaAllowed } from '../../common/persona.guard.js';
import { RedisService } from '../../common/redis.service.js';
import { QuotasService } from '../quotas/quotas.service.js';
import { ActivityService } from '../progress/activity.service.js';

const PersonaSchema = z.enum(TUTOR_PERSONAS);

const StartVoiceSchema = z.object({
  persona: PersonaSchema.default('auto'),
  locale: z.enum(['uz', 'ru', 'en']).default('uz'),
});

const FinishVoiceSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  durationSeconds: z.number().int().min(0).max(3600).default(0),
  transcript: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().min(1).max(2000),
      }),
    )
    .max(200)
    .default([]),
});

interface VoiceSessionRecord {
  userId: string;
  persona: TutorPersona;
  startedAt: number;
}

const DEFAULT_VOICE_DAILY_SESSIONS = 6;
const DEFAULT_VOICE_SESSION_SECONDS = 300;
/** Below this a call does not count as practice (no XP), but its transcript is still kept. */
const MIN_SECONDS_FOR_XP = 30;

/**
 * Ustoz voice room. The browser talks to Gemini Live directly with a single-use ephemeral
 * token; this controller only meters sessions, builds the persona prompt and stores the
 * transcript afterwards.
 */
@ApiTags('tutor')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RateLimitGuard)
@Controller('tutor/voice')
export class VoiceController {
  private readonly logger = new Logger(VoiceController.name);
  constructor(
    private readonly aiProvider: AiProvider,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly quotas: QuotasService,
    private readonly activity: ActivityService,
  ) {}

  private get maxSessionSeconds(): number {
    const value = Number(process.env.VOICE_SESSION_MAX_SECONDS);
    return Number.isFinite(value) && value >= 60
      ? Math.min(value, 1800)
      : DEFAULT_VOICE_SESSION_SECONDS;
  }

  /** What the student has left today (voice) and this week (tutor messages), for the Ustoz page. */
  @Get('limits')
  async limits(@CurrentUser() user: AuthUserPayload) {
    const now = new Date();
    const unlimited = user.role === 'ADMIN';
    const voiceLimit = Number(process.env.VOICE_DAILY_SESSIONS || DEFAULT_VOICE_DAILY_SESSIONS);
    let voiceUsed = 0;
    try {
      const raw = await this.redis.client.get(`voice:daily:${user.userId}:${studyDayKey(now)}`);
      voiceUsed = Math.min(voiceLimit, Number(raw ?? 0));
    } catch {
      // Redis down: show the full budget rather than failing the page; starting a call still checks.
    }
    const snapshot = await this.quotas.getSnapshot(user.userId);
    const messageLimit = snapshot.limits.tutorMessagesPerWeek;
    const messagesUsed = snapshot.usage.tutorMessagesUsed;

    // The study day starts at local (Tashkent) midnight; the week at Monday 00:00 UTC.
    const offsetMs = STUDY_TZ_OFFSET_MINUTES * 60_000;
    const local = new Date(now.getTime() + offsetMs);
    const nextLocalMidnight =
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1) - offsetMs;
    const daysToMonday = (8 - (now.getUTCDay() || 7)) % 7 || 7;
    const nextMonday = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysToMonday,
    );

    return {
      unlimited,
      planName: snapshot.planName,
      voice: {
        used: voiceUsed,
        limit: voiceLimit,
        remaining: Math.max(0, voiceLimit - voiceUsed),
        sessionMinutes: Math.round(this.maxSessionSeconds / 60),
        resetsAt: new Date(nextLocalMidnight).toISOString(),
      },
      messages: {
        used: messagesUsed,
        limit: messageLimit,
        remaining: messageLimit < 0 ? null : Math.max(0, messageLimit - messagesUsed),
        weekKey: getUtcWeekKey(now),
        resetsAt: new Date(nextMonday).toISOString(),
      },
    };
  }

  @Post('session')
  async start(@CurrentUser() user: AuthUserPayload, @Body() body: unknown) {
    const parsed = StartVoiceSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const { persona, locale } = parsed.data;
    assertPersonaAllowed(persona, user);

    // Live audio is never faked; without a real key the room is simply unavailable.
    if (isAiFakeEnabled() || (await this.aiProvider.resolveKey()).source === 'none') {
      throw new ServiceUnavailableException({
        code: 'VOICE_UNAVAILABLE',
        message: 'Voice tutor is not available right now.',
      });
    }

    // The owner (admin) tests the tutor all day; limits are for students.
    if (user.role !== 'ADMIN') {
      await this.assertDailyVoiceBudget(user.userId);
      await this.quotas.assertAndConsume(user.userId, 'TUTOR_MESSAGE');
    }

    try {
      const [account, recentEvals] = await Promise.all([
        this.prisma.client.user.findUnique({
          where: { id: user.userId },
          select: {
            name: true,
            createdAt: true,
            profile: { select: { targetBand: true, examDate: true } },
          },
        }),
        this.prisma.client.evaluation.findMany({
          where: { submission: { userId: user.userId } },
          orderBy: { createdAt: 'desc' },
          take: 2,
          select: { overallBand: true, feedback: true },
        }),
      ]);

      const examDate = account?.profile?.examDate ?? null;
      const now = new Date();
      const prompt = buildUstozLivePrompt({
        locale,
        persona,
        studentName: account?.name?.split(' ')[0] ?? null,
        targetBand: account?.profile?.targetBand ?? null,
        examDaysLeft: examDate ? daysBetweenKeys(studyDayKey(now), studyDayKey(examDate)) : null,
        daysTogether: account?.createdAt
          ? daysBetweenKeys(studyDayKey(account.createdAt), studyDayKey(now))
          : null,
        recentMistakesSummary:
          recentEvals
            .map((ev) => `Band ${ev.overallBand}: ${JSON.stringify(ev.feedback).slice(0, 300)}`)
            .join('\n') || undefined,
      });

      const maxSeconds = this.maxSessionSeconds;
      const ai = await this.aiProvider.get();
      const token = await ai.createLiveEphemeralToken({
        systemInstruction: prompt,
        voice: USTOZ_VOICES[persona],
        functionDeclarations: [setMoodToolDeclaration()],
        maxSessionSeconds: maxSeconds,
      });

      const sessionId = randomUUID();
      const record: VoiceSessionRecord = { userId: user.userId, persona, startedAt: Date.now() };
      await this.redis.client.set(
        `voice:session:${sessionId}`,
        JSON.stringify(record),
        'EX',
        maxSeconds + 15 * 60,
      );

      return {
        sessionId,
        token: token.tokenName,
        model: token.model,
        expiresAt: token.expireTime,
        maxSeconds,
        persona,
      };
    } catch (err) {
      await this.quotas.release(user.userId, 'TUTOR_MESSAGE').catch(() => undefined);
      this.logger.error(`Voice session start failed: ${(err as Error).message}`);
      if (err instanceof HttpException) throw err;
      throw new ServiceUnavailableException({
        code: 'VOICE_UNAVAILABLE',
        message: 'Voice tutor is not available right now.',
      });
    }
  }

  @Post('session/:id/finish')
  async finish(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = FinishVoiceSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('Session not found');

    // GETDEL makes finishing single-use, so one call cannot be replayed for XP.
    const raw = await this.redis.client.getdel(`voice:session:${id}`);
    const session = raw ? (JSON.parse(raw) as VoiceSessionRecord) : null;
    if (!session || session.userId !== user.userId) {
      throw new NotFoundException('Session not found');
    }

    // Trust the server clock over the client for how long the call lasted.
    const elapsed = Math.round((Date.now() - session.startedAt) / 1000);
    const duration = Math.min(parsed.data.durationSeconds, elapsed, this.maxSessionSeconds + 30);
    const turns = parsed.data.transcript;

    let conversationId: string | null = null;
    if (turns.length > 0) {
      const conversation = await this.prisma.client.tutorConversation.create({
        data: {
          userId: user.userId,
          title: parsed.data.title ?? 'Ovozli suhbat',
          persona: session.persona,
        },
      });
      const base = session.startedAt;
      await this.prisma.client.tutorMessage.createMany({
        data: turns.map((turn, index) => ({
          conversationId: conversation.id,
          role: turn.role,
          content: turn.text,
          // Keep the spoken order stable when sorting by createdAt.
          createdAt: new Date(base + index * 1000),
        })),
      });
      conversationId = conversation.id;
    }

    const spoke = turns.some((turn) => turn.role === 'user');
    const earnedXp = spoke && duration >= MIN_SECONDS_FOR_XP;
    if (earnedXp) await this.activity.record(user.userId, 'VOICE_SESSION');

    return { conversationId, durationSeconds: duration, earnedXp };
  }

  /** Live audio is the most expensive feature, so cap sessions per user per day (fails closed). */
  private async assertDailyVoiceBudget(userId: string): Promise<void> {
    const limit = Number(process.env.VOICE_DAILY_SESSIONS || DEFAULT_VOICE_DAILY_SESSIONS);
    let allowed: boolean;
    try {
      allowed = await this.redis.checkRateLimit(
        `voice:daily:${userId}:${studyDayKey(new Date())}`,
        limit,
        86_400,
      );
    } catch {
      throw new ServiceUnavailableException({
        code: 'VOICE_UNAVAILABLE',
        message: 'Voice tutor is temporarily unavailable.',
      });
    }
    if (!allowed) {
      throw new HttpException(
        {
          code: 'VOICE_DAILY_LIMIT',
          message: `Daily voice session limit reached (${limit}).`,
          limit,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
