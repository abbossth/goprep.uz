import { Module } from '@nestjs/common';
import { PrismaService } from './common/prisma.service.js';
import { AiProvider } from './common/ai.provider.js';
import { RedisService } from './common/redis.service.js';
import { StorageService } from './common/storage.service.js';
import { QueueService } from './common/queue.service.js';
import { JwtAuthGuard, RateLimitGuard, RolesGuard } from './common/auth.guard.js';
import { HealthController } from './modules/health/health.controller.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { UsersController } from './modules/users/users.controller.js';
import { QuotasService } from './modules/quotas/quotas.service.js';
import { SubmissionsController } from './modules/submissions/submissions.controller.js';
import { SubmissionsGateway } from './modules/submissions/submissions.gateway.js';
import { TestsController } from './modules/tests/tests.controller.js';
import { TutorController } from './modules/tutor/tutor.controller.js';
import { VoiceController } from './modules/tutor/voice.controller.js';
import { AdminController } from './modules/admin/admin.controller.js';
import { EmailService } from './modules/auth/email.transport.js';
import { ActivityService } from './modules/progress/activity.service.js';

@Module({
  controllers: [
    HealthController,
    AuthController,
    UsersController,
    SubmissionsController,
    TestsController,
    TutorController,
    VoiceController,
    AdminController,
  ],
  providers: [
    PrismaService,
    AiProvider,
    RedisService,
    StorageService,
    QueueService,
    QuotasService,
    EmailService,
    ActivityService,
    JwtAuthGuard,
    RolesGuard,
    RateLimitGuard,
    SubmissionsGateway,
  ],
})
export class AppModule {}
