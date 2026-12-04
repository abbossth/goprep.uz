import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { verifyApiJwt } from '../../common/auth.guard.js';
import { PrismaService } from '../../common/prisma.service.js';
import { QueueService } from '../../common/queue.service.js';

@Injectable()
@WebSocketGateway({
  namespace: '/ws',
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    credentials: true,
  },
})
export class SubmissionsGateway implements OnGatewayConnection, OnModuleInit {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(SubmissionsGateway.name);

  constructor(
    private readonly queueService: QueueService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    // BullMQ only emits `failed` here once retries are exhausted, but the worker stores the
    // authoritative status, so always forward what the DB says rather than assuming FAILED.
    const events = this.queueService.submissionEvents;
    if (!events) return; // Realtime disabled: clients poll /submissions/:id instead.
    events.on('completed', ({ jobId }) => {
      void this.pushSubmissionUpdate(jobId);
    });
    events.on('failed', ({ jobId }) => {
      void this.pushSubmissionUpdate(jobId);
    });
  }

  private async pushSubmissionUpdate(jobId: string): Promise<void> {
    try {
      const submissionId = jobId.replace(/^sub_/, '');
      const submission = await this.prisma.client.submission.findUnique({
        where: { id: submissionId },
        include: { evaluation: true },
      });
      if (!submission) return;
      this.server.to(`user:${submission.userId}`).emit('submission:update', {
        submissionId: submission.id,
        status: submission.status,
        evaluation: submission.evaluation,
        errorMessage: submission.errorMessage,
      });
    } catch (err) {
      // An unhandled rejection in an event listener would crash the API process.
      this.logger.error(`Failed to push submission update for ${jobId}: ${String(err)}`);
    }
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ||
        (client.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '');
      if (!token) {
        client.disconnect(true);
        return;
      }
      const user = await verifyApiJwt(token);
      await client.join(`user:${user.userId}`);
    } catch {
      client.disconnect(true);
    }
  }
}
