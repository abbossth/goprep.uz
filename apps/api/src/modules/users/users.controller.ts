import { BadRequestException, Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { calculateOverallIeltsBand, calculateWritingOverallBand } from '@goprep/shared';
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
    const [user, quota, submissions, attempts] = await Promise.all([
      this.prisma.client.user.findUnique({
        where: { id: authUser.userId },
        include: { profile: true },
      }),
      this.quotas.getSnapshot(authUser.userId),
      this.prisma.client.submission.findMany({
        where: { userId: authUser.userId },
        include: { evaluation: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.client.attempt.findMany({
        where: { userId: authUser.userId },
        include: { test: true },
        orderBy: { startedAt: 'desc' },
        take: 20,
      }),
    ]);

    const doneWritingT1 = submissions.find((s) => s.type === 'WRITING_T1' && s.evaluation);
    const doneWritingT2 = submissions.find((s) => s.type === 'WRITING_T2' && s.evaluation);
    const doneSpeaking = submissions.find((s) => s.type === 'SPEAKING' && s.evaluation);
    const doneReading = attempts.find((a) => a.test.skill === 'READING' && a.bandScore !== null);
    const doneListening = attempts.find((a) => a.test.skill === 'LISTENING' && a.bandScore !== null);

    const writingBand =
      doneWritingT1?.evaluation && doneWritingT2?.evaluation
        ? calculateWritingOverallBand(
            doneWritingT1.evaluation.overallBand,
            doneWritingT2.evaluation.overallBand,
          )
        : doneWritingT2?.evaluation?.overallBand ?? doneWritingT1?.evaluation?.overallBand ?? null;

    const speakingBand = doneSpeaking?.evaluation?.overallBand ?? null;
    const readingBand = doneReading?.bandScore ?? null;
    const listeningBand = doneListening?.bandScore ?? null;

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

    const weakAreas: string[] = [];
    if (writingBand !== null && writingBand < (user?.profile?.targetBand ?? 7.0)) {
      weakAreas.push('Writing');
    }
    if (speakingBand !== null && speakingBand < (user?.profile?.targetBand ?? 7.0)) {
      weakAreas.push('Speaking');
    }
    if (readingBand !== null && readingBand < (user?.profile?.targetBand ?? 7.0)) {
      weakAreas.push('Reading');
    }
    if (listeningBand !== null && listeningBand < (user?.profile?.targetBand ?? 7.0)) {
      weakAreas.push('Listening');
    }

    return {
      user: user
        ? {
            id: user.id,
            email: user.email,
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
        streakDays: user?.profile?.streakDays ?? 0,
        weakAreas,
        recentSubmissions: submissions.slice(0, 8),
        recentAttempts: attempts.slice(0, 8),
      },
    };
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
