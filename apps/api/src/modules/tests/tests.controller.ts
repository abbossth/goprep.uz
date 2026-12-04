import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { roundToNearestHalfBand } from '@goprep/shared';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  CurrentUser,
  JwtAuthGuard,
  RateLimitGuard,
  type AuthUserPayload,
} from '../../common/auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';
import { AiProvider } from '../../common/ai.provider.js';
import { StorageService } from '../../common/storage.service.js';
import { QuotasService } from '../quotas/quotas.service.js';
import { ActivityService } from '../progress/activity.service.js';

const SubmitTestAnswersSchema = z.object({
  answers: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
});

const EXAMINER_TTS_STYLE = 'Calm, clear, neutral British IELTS examiner voice';

const TtsQuestionSchema = z.object({
  text: z.string().trim().min(2).max(600),
  voice: z.enum(['Kore', 'Charon', 'Puck']).default('Kore'),
});

function normalizeAnswer(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim().replace(/\s+/g, ' ').toLowerCase()).join('|');
  }
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function isAnswerMatch(
  userAnswer: unknown,
  correctAnswer: unknown,
  acceptedVariants: unknown,
): boolean {
  const normalizedUser = normalizeAnswer(userAnswer);
  if (!normalizedUser) return false;

  const candidates: string[] = [];
  if (correctAnswer !== null && correctAnswer !== undefined) {
    candidates.push(normalizeAnswer(correctAnswer));
  }
  if (Array.isArray(acceptedVariants)) {
    for (const v of acceptedVariants) {
      candidates.push(normalizeAnswer(v));
    }
  }
  return candidates.includes(normalizedUser);
}

@ApiTags('tests')
@Controller('tests')
export class TestsController {
  constructor(
    private readonly aiProvider: AiProvider,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly quotas: QuotasService,
    private readonly activity: ActivityService,
  ) {}

  private ai() {
    return this.aiProvider.get('tests', async (record) => {
      await this.prisma.client.aiUsage.create({ data: record });
    });
  }

  @Get()
  async listTests(@Query('skill') skill?: string, @Query('testType') testType?: string) {
    const tests = await this.prisma.client.test.findMany({
      where: {
        isPublished: true,
        ...(skill ? { skill: skill as 'READING' | 'LISTENING' | 'WRITING' | 'SPEAKING' } : {}),
        ...(testType ? { testType: testType as 'ACADEMIC' | 'GENERAL_TRAINING' } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        skill: true,
        testType: true,
        durationSec: true,
        isSample: true,
      },
    });
    return { tests };
  }

  @Get(':slug')
  async getTest(@Param('slug') slug: string) {
    const test = await this.prisma.client.test.findUnique({
      where: { slug },
      include: {
        sections: {
          orderBy: { orderIndex: 'asc' },
          select: {
            id: true,
            orderIndex: true,
            title: true,
            passageText: true,
            audioUrl: true,
            imageUrl: true,
            metadata: true,
            questions: {
              orderBy: { orderIndex: 'asc' },
              select: {
                id: true,
                orderIndex: true,
                type: true,
                prompt: true,
                options: true,
                points: true,
              },
            },
          },
        },
      },
    });

    if (!test || !test.isPublished) {
      throw new NotFoundException('Test not found');
    }

    // Sign private R2 object keys on section audio/image if stored as object keys (not /samples/ or http URLs)
    const sections = await Promise.all(
      test.sections.map(async (sec) => {
        const audioUrl =
          sec.audioUrl && !sec.audioUrl.startsWith('/') && !sec.audioUrl.startsWith('http')
            ? await this.storage.getPlaybackUrl(sec.audioUrl)
            : sec.audioUrl;
        const imageUrl =
          sec.imageUrl && !sec.imageUrl.startsWith('/') && !sec.imageUrl.startsWith('http')
            ? await this.storage.getPlaybackUrl(sec.imageUrl)
            : sec.imageUrl;
        return { ...sec, audioUrl, imageUrl };
      }),
    );

    return { test: { ...test, sections } };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @Post(':slug/submit')
  async submitPracticeTest(
    @CurrentUser() user: AuthUserPayload,
    @Param('slug') slug: string,
    @Body() body: unknown,
  ) {
    const parsed = SubmitTestAnswersSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const test = await this.prisma.client.test.findUnique({
      where: { slug },
      include: {
        sections: {
          include: { questions: true },
        },
      },
    });
    if (!test) {
      throw new NotFoundException('Test not found');
    }

    const allQuestions = test.sections.flatMap((s) => s.questions);
    let rawScore = 0;
    let totalPoints = 0;

    const gradedItems = allQuestions.map((q) => {
      totalPoints += q.points;
      const userAnswer = parsed.data.answers[q.id] ?? '';
      const isCorrect = isAnswerMatch(userAnswer, q.correctAnswer, q.acceptedVariants);
      if (isCorrect) rawScore += q.points;
      return {
        questionId: q.id,
        type: q.type,
        prompt: q.prompt,
        userAnswer,
        correctAnswer: q.correctAnswer,
        isCorrect,
        explanation: q.explanation,
      };
    });

    const scaledOutOf40 = totalPoints > 0 ? Math.round((rawScore / totalPoints) * 40) : 0;

    const lookupTable = await this.prisma.client.bandConversionTable.findFirst({
      where: {
        skill: test.skill,
        testType: test.skill === 'LISTENING' ? 'ACADEMIC' : test.testType,
        minRaw: { lte: scaledOutOf40 },
        maxRaw: { gte: scaledOutOf40 },
      },
    });

    const bandScore = lookupTable?.band ?? roundToNearestHalfBand((scaledOutOf40 / 40) * 9);

    const attempt = await this.prisma.client.attempt.create({
      data: {
        userId: user.userId,
        testId: test.id,
        rawScore,
        bandScore,
        completedAt: new Date(),
        answers: {
          create: gradedItems.map((item) => ({
            questionId: item.questionId,
            response: item.userAnswer,
            isCorrect: item.isCorrect,
          })),
        },
      },
    });

    await this.activity.record(user.userId, test.skill === 'LISTENING' ? 'LISTENING' : 'READING');

    return {
      attemptId: attempt.id,
      rawScore,
      totalPoints,
      scaledOutOf40,
      bandScore,
      results: gradedItems,
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @Post('tts')
  async getOrCreateExaminerTts(@CurrentUser() user: AuthUserPayload, @Body() body: unknown) {
    const parsed = TtsQuestionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const { text, voice } = parsed.data;
    const style = EXAMINER_TTS_STYLE;
    const cacheKey = createHash('sha256').update(`${text}::${voice}::${style}`).digest('hex');

    const cached = await this.prisma.client.ttsCache.findUnique({
      where: { cacheKey },
    });
    if (cached) {
      return {
        audioUrl: await this.storage.getPlaybackUrl(cached.objectKey),
        cached: true,
        model: cached.model,
      };
    }

    await this.quotas.assertTtsBudget(user.userId);

    const tts = await (
      await this.ai()
    ).generateSpeech({
      text,
      voice,
      style,
      feature: 'EXAMINER_TTS',
    });

    const objectKey = `tts/${cacheKey}.wav`;
    await this.storage.putObject({
      objectKey,
      body: tts.audioBuffer,
      contentType: tts.mimeType,
    });
    const audioUrl = await this.storage.getPlaybackUrl(objectKey);

    await this.prisma.client.ttsCache.create({
      data: {
        cacheKey,
        textHash: createHash('sha256').update(text).digest('hex'),
        voice,
        style,
        objectKey,
        mimeType: tts.mimeType,
        model: tts.model,
      },
    });

    return {
      audioUrl,
      cached: false,
      model: tts.model,
    };
  }
}
