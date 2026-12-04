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
import { AiService, loadAiConfigFromEnv, roundToNearestHalfBand } from '@goprep/shared';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  CurrentUser,
  JwtAuthGuard,
  RateLimitGuard,
  type AuthUserPayload,
} from '../../common/auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';
import { StorageService } from '../../common/storage.service.js';
import { QuotasService } from '../quotas/quotas.service.js';

const SubmitTestAnswersSchema = z.object({
  answers: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
});

/** Server-controlled examiner delivery; clients cannot inject their own style prompt. */
const EXAMINER_TTS_STYLE = 'Calm, clear, neutral British IELTS examiner voice';

const TtsQuestionSchema = z.object({
  // An IELTS speaking question (Part 2 cue cards included) fits comfortably in 600 characters.
  text: z.string().trim().min(2).max(600),
  voice: z.enum(['Kore', 'Charon', 'Puck']).default('Kore'),
});

function normalizeAnswer(value: unknown): string {
  if (Array.isArray(value)) return value.map((v) => String(v).trim().toLowerCase()).join('|');
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

@ApiTags('tests')
@Controller('tests')
export class TestsController {
  private readonly ai: AiService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly quotas: QuotasService,
  ) {
    this.ai = new AiService(loadAiConfigFromEnv(), async (record) => {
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
          include: {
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
    return { test };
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
      const expected = q.correctAnswer;
      const isCorrect =
        expected !== null &&
        normalizeAnswer(userAnswer) !== '' &&
        normalizeAnswer(userAnswer) === normalizeAnswer(expected);
      if (isCorrect) rawScore += q.points;
      return {
        questionId: q.id,
        prompt: q.prompt,
        userAnswer,
        correctAnswer: expected,
        isCorrect,
        explanation: q.explanation,
      };
    });

    // Scale sample test score to 40-question IELTS band conversion table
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

    // Only uncached generations cost money, so only they count against the daily budget.
    await this.quotas.assertTtsBudget(user.userId);

    const tts = await this.ai.generateSpeech({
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
