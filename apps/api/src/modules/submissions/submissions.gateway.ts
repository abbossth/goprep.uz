import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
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

  constructor(
    private readonly queueService: QueueService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.queueService.submissionEvents.on('completed', async ({ jobId }) => {
      const submissionId = jobId.replace(/^sub_/, '');
      const submission = await this.prisma.client.submission.findUnique({
        where: { id: submissionId },
        include: { evaluation: true },
      });
      if (submission) {
        this.server.to(`user:${submission.userId}`).emit('submission:update', {
          submissionId: submission.id,
          status: submission.status,
          evaluation: submission.evaluation,
        });
      }
    });

    this.queueService.submissionEvents.on('failed', async ({ jobId, failedReason }) => {
      const submissionId = jobId.replace(/^sub_/, '');
      const submission = await this.prisma.client.submission.findUnique({
        where: { id: submissionId },
      });
      if (submission) {
        this.server.to(`user:${submission.userId}`).emit('submission:update', {
          submissionId: submission.id,
          status: 'FAILED',
          errorMessage: failedReason,
        });
      }
    });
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
