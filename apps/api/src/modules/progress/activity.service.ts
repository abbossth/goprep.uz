import { Injectable, Logger } from '@nestjs/common';
import { XP_REWARDS, applyActivityToStreak, type ActivityKind } from '@goprep/shared';
import { PrismaService } from '../../common/prisma.service.js';

/**
 * Records a study action: awards XP and advances the daily streak (Tashkent study days).
 * Never throws — gamification must not break the action that earned it.
 */
@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(userId: string, kind: ActivityKind, now = new Date()): Promise<void> {
    try {
      const profile = await this.prisma.client.profile.findUnique({
        where: { userId },
        select: { streakDays: true, longestStreak: true, lastActiveAt: true },
      });
      const next = applyActivityToStreak(
        profile ?? { streakDays: 0, longestStreak: 0, lastActiveAt: null },
        now,
      );
      await this.prisma.client.profile.upsert({
        where: { userId },
        update: {
          streakDays: next.streakDays,
          longestStreak: next.longestStreak,
          lastActiveAt: next.lastActiveAt,
          xp: { increment: XP_REWARDS[kind] },
        },
        create: {
          userId,
          streakDays: next.streakDays,
          longestStreak: next.longestStreak,
          lastActiveAt: next.lastActiveAt,
          xp: XP_REWARDS[kind],
        },
      });
    } catch (err) {
      this.logger.warn(`Could not record ${kind} activity for ${userId}: ${String(err)}`);
    }
  }
}
