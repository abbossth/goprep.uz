import { BadRequestException, Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  addDaysToKey,
  buildDailyPlan,
  calculateOverallIeltsBand,
  calculateWritingOverallBand,
  currentOverallEstimate,
  daysBetweenKeys,
  effectiveStreak,
  forecastBand,
  levelForXp,
  studyDayKey,
  type PlanTaskKind,
} from '@goprep/shared';
import { z } from 'zod';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';
import { QuotasService } from '../quotas/quotas.service.js';

const OnboardingSchema = z.object({
  targetBand: z.number().min(4).max(9),
  examDate: z.string().datetime().nullable().optional(),
  testType: z.enum(['ACADEMIC', 'GENERAL_TRAINING']),
  level: z.string().min(2).max(30),
  locale: z.enum(['uz', 'ru', 'en']).default('uz'),
});

const UpdateProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  targetBand: z.number().min(4).max(9).multipleOf(0.5).optional(),
  examDate: z.string().datetime().nullable().optional(),
  testType: z.enum(['ACADEMIC', 'GENERAL_TRAINING']).optional(),
  level: z.string().min(2).max(30).optional(),
  locale: z.enum(['uz', 'ru', 'en']).optional(),
});

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quotas: QuotasService,
  ) {}

  @Get('me')
  async getMe(@CurrentUser() authUser: AuthUserPayload) {
    const [user, quota, submissions, attempts, wrongAnswers] = await Promise.all([
      this.prisma.client.user.findUnique({
        where: { id: authUser.userId },
        include: { profile: true },
      }),
      this.quotas.getSnapshot(authUser.userId),
      this.prisma.client.submission.findMany({
        where: { userId: authUser.userId },
        include: { evaluation: true },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      this.prisma.client.attempt.findMany({
        where: { userId: authUser.userId },
        include: { test: true },
        orderBy: { startedAt: 'desc' },
        take: 25,
      }),
      this.prisma.client.answer.findMany({
        where: {
          attempt: { userId: authUser.userId },
          isCorrect: false,
        },
        include: { question: { select: { type: true } } },
        take: 50,
      }),
    ]);

    const doneWritingT1 = submissions.find((s) => s.type === 'WRITING_T1' && s.evaluation);
    const doneWritingT2 = submissions.find((s) => s.type === 'WRITING_T2' && s.evaluation);
    const doneSpeakingList = submissions.filter((s) => s.type === 'SPEAKING' && s.evaluation);
    const doneReadingList = attempts.filter(
      (a) => a.test.skill === 'READING' && a.bandScore !== null,
    );
    const doneListeningList = attempts.filter(
      (a) => a.test.skill === 'LISTENING' && a.bandScore !== null,
    );

    const writingBand =
      doneWritingT1?.evaluation && doneWritingT2?.evaluation
        ? calculateWritingOverallBand(
            doneWritingT1.evaluation.overallBand,
            doneWritingT2.evaluation.overallBand,
          )
        : (doneWritingT2?.evaluation?.overallBand ??
          doneWritingT1?.evaluation?.overallBand ??
          null);

    const speakingBand = doneSpeakingList[0]?.evaluation?.overallBand ?? null;
    const readingBand = doneReadingList[0]?.bandScore ?? null;
    const listeningBand = doneListeningList[0]?.bandScore ?? null;

    const speakingTrend =
      doneSpeakingList.length >= 2
        ? Number(
            (
              doneSpeakingList[0]!.evaluation!.overallBand -
              doneSpeakingList[1]!.evaluation!.overallBand
            ).toFixed(1),
          )
        : null;
    const readingTrend =
      doneReadingList.length >= 2
        ? Number(
            ((doneReadingList[0]!.bandScore ?? 0) - (doneReadingList[1]!.bandScore ?? 0)).toFixed(
              1,
            ),
          )
        : null;
    const listeningTrend =
      doneListeningList.length >= 2
        ? Number(
            (
              (doneListeningList[0]!.bandScore ?? 0) - (doneListeningList[1]!.bandScore ?? 0)
            ).toFixed(1),
          )
        : null;

    const writingDoneList = submissions.filter(
      (s) => (s.type === 'WRITING_T1' || s.type === 'WRITING_T2') && s.evaluation,
    );
    const writingTrend =
      writingDoneList.length >= 2
        ? Number(
            (
              writingDoneList[0]!.evaluation!.overallBand -
              writingDoneList[1]!.evaluation!.overallBand
            ).toFixed(1),
          )
        : null;

    const overallEstimated =
      writingBand !== null &&
      speakingBand !== null &&
      readingBand !== null &&
      listeningBand !== null
        ? calculateOverallIeltsBand({
            listening: listeningBand,
            reading: readingBand,
            writing: writingBand,
            speaking: speakingBand,
          })
        : null;

    // Derive weak areas from frequent low-scoring criteria and missed question types
    const criterionCounts = new Map<string, number>();
    for (const sub of submissions) {
      if (!sub.evaluation) continue;
      const criteria = sub.evaluation.criteria as Record<string, { band?: number }>;
      for (const [k, v] of Object.entries(criteria)) {
        if (typeof v?.band === 'number' && v.band < (user?.profile?.targetBand ?? 7.0)) {
          criterionCounts.set(k, (criterionCounts.get(k) ?? 0) + 1);
        }
      }
    }
    const missedTypeCounts = new Map<string, number>();
    for (const ans of wrongAnswers) {
      const qType = ans.question.type;
      missedTypeCounts.set(qType, (missedTypeCounts.get(qType) ?? 0) + 1);
    }

    const weakAreas = [
      ...[...criterionCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k]) => k),
      ...[...missedTypeCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([k]) => k),
    ];

    // Time-series chart points (oldest -> newest)
    const progressChart = [
      ...submissions
        .filter((s) => s.evaluation)
        .map((s) => ({
          date: s.createdAt.toISOString(),
          skill: s.type.startsWith('WRITING') ? 'WRITING' : 'SPEAKING',
          band: s.evaluation!.overallBand,
        })),
      ...attempts
        .filter((a) => a.bandScore !== null)
        .map((a) => ({
          date: a.startedAt.toISOString(),
          skill: a.test.skill,
          band: a.bandScore!,
        })),
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-16);

    const progress = await this.buildProgress(authUser.userId, user?.profile ?? null, {
      listening: listeningBand,
      reading: readingBand,
      writing: writingBand,
      speaking: speakingBand,
    });

    return {
      user: user
        ? {
            id: user.id,
            email: user.email,
            emailVerified: user.emailVerified,
            name: user.name,
            role: user.role,
            profile: user.profile,
          }
        : null,
      quota,
      dashboard: {
        estimatedBands: {
          listening: listeningBand,
          reading: readingBand,
          writing: writingBand,
          speaking: speakingBand,
          overall: overallEstimated,
        },
        trends: {
          listening: listeningTrend,
          reading: readingTrend,
          writing: writingTrend,
          speaking: speakingTrend,
        },
        progressChart,
        streakDays: user?.profile?.streakDays ?? 0,
        weakAreas,
        recentSubmissions: submissions.slice(0, 10),
        recentAttempts: attempts.slice(0, 10),
        progress,
      },
    };
  }

  /** Gamification + planning summary: level, streak, forecast, today's plan and a 12-week activity map. */
  private async buildProgress(
    userId: string,
    profile: {
      xp: number;
      streakDays: number;
      longestStreak: number;
      lastActiveAt: Date | null;
      targetBand: number;
      examDate: Date | null;
    } | null,
    bands: {
      listening: number | null;
      reading: number | null;
      writing: number | null;
      speaking: number | null;
    },
  ) {
    const now = new Date();
    const today = studyDayKey(now);
    const windowStartKey = addDaysToKey(today, -83);
    // Day keys are Tashkent dates; query a little wider in UTC and bucket afterwards.
    const since = new Date(Date.parse(`${windowStartKey}T00:00:00Z`) - 6 * 60 * 60 * 1000);

    const [subs, atts, msgs] = await Promise.all([
      this.prisma.client.submission.findMany({
        where: { userId, createdAt: { gte: since } },
        select: { createdAt: true, type: true },
      }),
      this.prisma.client.attempt.findMany({
        where: { userId, startedAt: { gte: since } },
        select: { startedAt: true, test: { select: { skill: true } } },
      }),
      this.prisma.client.tutorMessage.findMany({
        where: { role: 'user', createdAt: { gte: since }, conversation: { userId } },
        select: { createdAt: true },
      }),
    ]);

    const counts = new Map<string, number>();
    const doneToday: Partial<Record<PlanTaskKind, boolean>> = {};
    const bump = (date: Date, kind: PlanTaskKind) => {
      const key = studyDayKey(date);
      if (key < windowStartKey) return;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (key === today) doneToday[kind] = true;
    };
    for (const s of subs) bump(s.createdAt, s.type === 'SPEAKING' ? 'SPEAKING' : 'WRITING');
    for (const a of atts) bump(a.startedAt, a.test.skill === 'LISTENING' ? 'LISTENING' : 'READING');
    for (const m of msgs) bump(m.createdAt, 'TUTOR');

    const activity = Array.from({ length: 84 }, (_, i) => {
      const date = addDaysToKey(windowStartKey, i);
      return { date, count: counts.get(date) ?? 0 };
    });
    const activeDaysLast14 = activity.slice(-14).filter((d) => d.count > 0).length;

    const examDate = profile?.examDate ?? null;
    const daysUntilExam = examDate ? daysBetweenKeys(today, studyDayKey(examDate)) : null;
    const current = currentOverallEstimate(bands);

    return {
      today,
      level: levelForXp(profile?.xp ?? 0),
      streak: {
        // Activity logged before streak tracking existed still counts for today.
        current: Math.max(
          effectiveStreak(
            { streakDays: profile?.streakDays ?? 0, lastActiveAt: profile?.lastActiveAt ?? null },
            now,
          ),
          counts.has(today) ? 1 : 0,
        ),
        longest: profile?.longestStreak ?? 0,
        activeToday: counts.has(today),
      },
      exam: {
        date: examDate ? examDate.toISOString() : null,
        daysLeft: daysUntilExam,
      },
      bands: {
        current,
        forecast: forecastBand({ current, daysUntilExam, activeDaysLast14 }),
        target: profile?.targetBand ?? 7.0,
      },
      plan: buildDailyPlan({ bands, dayKey: today, doneToday }),
      activity,
      activeDaysLast14,
    };
  }

  /** Profile page edits: name and exam goals. Does not touch streak or onboarding state. */
  @Patch('me')
  async updateMe(@CurrentUser() authUser: AuthUserPayload, @Body() body: unknown) {
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const { name, examDate, ...rest } = parsed.data;
    const profileData = {
      ...rest,
      ...(examDate !== undefined ? { examDate: examDate ? new Date(examDate) : null } : {}),
    };
    const user = await this.prisma.client.user.update({
      where: { id: authUser.userId },
      data: {
        ...(name ? { name } : {}),
        profile: {
          upsert: { update: profileData, create: profileData },
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        profile: true,
      },
    });
    return { user };
  }

  @Patch('me/onboarding')
  async updateOnboarding(@CurrentUser() authUser: AuthUserPayload, @Body() body: unknown) {
    const parsed = OnboardingSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const profile = await this.prisma.client.profile.upsert({
      where: { userId: authUser.userId },
      update: {
        targetBand: parsed.data.targetBand,
        examDate: parsed.data.examDate ? new Date(parsed.data.examDate) : null,
        testType: parsed.data.testType,
        level: parsed.data.level,
        locale: parsed.data.locale,
        onboardingDone: true,
        lastActiveAt: new Date(),
      },
      create: {
        userId: authUser.userId,
        targetBand: parsed.data.targetBand,
        examDate: parsed.data.examDate ? new Date(parsed.data.examDate) : null,
        testType: parsed.data.testType,
        level: parsed.data.level,
        locale: parsed.data.locale,
        onboardingDone: true,
        lastActiveAt: new Date(),
      },
    });

    return { profile };
  }
}
