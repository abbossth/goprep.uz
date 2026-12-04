import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  buildTutorSystemPrompt,
  getTutorTtsStylePrompt,
  TUTOR_PERSONAS,
  TutorReplySchema,
  type TutorPersona,
} from '@goprep/shared';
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
import { assertPersonaAllowed } from '../../common/persona.guard.js';
import { StorageService } from '../../common/storage.service.js';
import { QuotasService } from '../quotas/quotas.service.js';
import { ActivityService } from '../progress/activity.service.js';

const CreateConversationSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  persona: z.enum(TUTOR_PERSONAS).default('auto'),
});

const RenameConversationSchema = z.object({
  title: z.string().trim().min(1).max(120),
});

const SendTutorMessageSchema = z.object({
  message: z.string().min(1).max(2000),
  locale: z.enum(['uz', 'ru', 'en']).default('uz'),
  persona: z.enum(TUTOR_PERSONAS).optional(),
});

@ApiTags('tutor')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RateLimitGuard)
@Controller('tutor')
export class TutorController {
  constructor(
    private readonly aiProvider: AiProvider,
    private readonly prisma: PrismaService,
    private readonly quotas: QuotasService,
    private readonly storage: StorageService,
    private readonly activity: ActivityService,
  ) {}

  @Get('conversations')
  async listConversations(@CurrentUser() user: AuthUserPayload) {
    const conversations = await this.prisma.client.tutorConversation.findMany({
      where: { userId: user.userId },
      orderBy: { updatedAt: 'desc' },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 40,
        },
      },
    });
    return { conversations };
  }

  @Post('conversations')
  async createConversation(@CurrentUser() user: AuthUserPayload, @Body() body: unknown) {
    const parsed = CreateConversationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    assertPersonaAllowed(parsed.data.persona, user);
    const conversation = await this.prisma.client.tutorConversation.create({
      data: {
        userId: user.userId,
        title: parsed.data.title ?? 'Ustoz bilan suhbat',
        persona: parsed.data.persona,
      },
    });
    return { conversation };
  }

  @Patch('conversations/:id')
  async renameConversation(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = RenameConversationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const existing = await this.prisma.client.tutorConversation.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException('Conversation not found');

    const conversation = await this.prisma.client.tutorConversation.update({
      where: { id },
      data: { title: parsed.data.title },
    });
    return { conversation };
  }

  @Delete('conversations/:id')
  async deleteConversation(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const existing = await this.prisma.client.tutorConversation.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException('Conversation not found');

    await this.prisma.client.tutorConversation.delete({ where: { id } });
    return { deleted: true };
  }

  @Post('conversations/:id/messages')
  async sendMessage(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = SendTutorMessageSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const conversation = await this.prisma.client.tutorConversation.findFirst({
      where: { id, userId: user.userId },
      include: {
        messages: { orderBy: { createdAt: 'desc' }, take: 8 },
      },
    });
    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    assertPersonaAllowed((parsed.data.persona ?? conversation.persona) as TutorPersona, user);
    if (user.role !== 'ADMIN') await this.quotas.assertAndConsume(user.userId, 'TUTOR_MESSAGE');

    await this.prisma.client.tutorMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'user',
        content: parsed.data.message,
      },
    });

    const [recentEvals, wrongAnswers] = await Promise.all([
      this.prisma.client.evaluation.findMany({
        where: { submission: { userId: user.userId } },
        orderBy: { createdAt: 'desc' },
        take: 3,
      }),
      this.prisma.client.answer.findMany({
        where: { attempt: { userId: user.userId }, isCorrect: false },
        include: { question: { select: { type: true, prompt: true, correctAnswer: true } } },
        take: 5,
      }),
    ]);

    const evalSummary = recentEvals
      .map((ev) => `Band ${ev.overallBand}: ${JSON.stringify(ev.feedback).slice(0, 350)}`)
      .join('\n');
    const answerSummary = wrongAnswers
      .map(
        (ans) =>
          `Missed ${ans.question.type}: "${ans.question.prompt.slice(0, 90)}" (user=${JSON.stringify(ans.response)}, expected=${JSON.stringify(ans.question.correctAnswer)})`,
      )
      .join('\n');
    const recentMistakesSummary =
      [evalSummary, answerSummary].filter(Boolean).join('\n') || undefined;

    const persona = (parsed.data.persona ?? conversation.persona) as TutorPersona;
    const systemPrompt = buildTutorSystemPrompt({
      locale: parsed.data.locale,
      persona,
      recentMistakesSummary,
    });

    const historyText = conversation.messages
      .reverse()
      .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
      .join('\n');

    const ai = await this.aiProvider.get();
    const result = await ai
      .generateStructured({
        feature: 'TUTOR_CHAT',
        modelTier: 'fast',
        systemInstruction: systemPrompt,
        input: historyText ? `${historyText}\nUSER: ${parsed.data.message}` : parsed.data.message,
        schema: TutorReplySchema,
        userId: user.userId,
      })
      .catch(async (err: unknown) => {
        await this.quotas.release(user.userId, 'TUTOR_MESSAGE').catch(() => undefined);
        throw err;
      });

    await this.prisma.client.aiUsage.create({
      data: {
        userId: user.userId,
        ...result.usage,
      },
    });

    const assistantMessage = await this.prisma.client.tutorMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'assistant',
        content: result.data.reply,
      },
    });

    await this.prisma.client.tutorConversation.update({
      where: { id: conversation.id },
      data: { persona, updatedAt: new Date() },
    });

    await this.activity.record(user.userId, 'TUTOR_MESSAGE');

    return {
      message: assistantMessage,
      followUpSuggestions: result.data.followUpSuggestions,
    };
  }

  @Post('messages/:messageId/tts')
  async synthesizeReply(
    @CurrentUser() user: AuthUserPayload,
    @Param('messageId') messageId: string,
  ) {
    const msg = await this.prisma.client.tutorMessage.findFirst({
      where: {
        id: messageId,
        conversation: { userId: user.userId },
      },
      include: { conversation: true },
    });
    if (!msg) {
      throw new NotFoundException('Message not found');
    }

    if (msg.ttsObjectKey) {
      return {
        audioUrl: await this.storage.getPlaybackUrl(msg.ttsObjectKey),
        cached: true,
      };
    }

    const persona = (msg.conversation.persona as TutorPersona) || 'friendly';
    const voice =
      persona === 'strict_examiner' ? 'Charon' : persona === 'hot_tempered' ? 'Algenib' : 'Kore';
    const style = getTutorTtsStylePrompt(persona);
    const cacheKey = createHash('sha256')
      .update(`${msg.content}::${voice}::${style}`)
      .digest('hex');

    const existingCache = await this.prisma.client.ttsCache.findUnique({
      where: { cacheKey },
    });

    if (existingCache) {
      await this.prisma.client.tutorMessage.update({
        where: { id: msg.id },
        data: { ttsObjectKey: existingCache.objectKey },
      });
      return {
        audioUrl: await this.storage.getPlaybackUrl(existingCache.objectKey),
        cached: true,
      };
    }

    await this.quotas.assertTtsBudget(user.userId);

    const ai = await this.aiProvider.get();
    const tts = await ai.generateSpeech({
      text: msg.content.slice(0, 1200),
      voice,
      style,
      feature: 'TUTOR_TTS',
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
        textHash: createHash('sha256').update(msg.content).digest('hex'),
        voice,
        style,
        objectKey,
        mimeType: tts.mimeType,
        model: tts.model,
      },
    });

    await this.prisma.client.tutorMessage.update({
      where: { id: msg.id },
      data: { ttsObjectKey: objectKey },
    });

    return { audioUrl, cached: false };
  }
}
