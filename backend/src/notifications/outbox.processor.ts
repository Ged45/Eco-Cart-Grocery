import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from './notifications.service.js';

/**
 * Polls the OutboxEvent table every 5 seconds and processes pending events.
 * This is the transactional-outbox consumer; it handles retries with
 * exponential back-off and caps attempts at 5.
 */
@Injectable()
export class OutboxProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxProcessor.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.processPending(), 5_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async processPending(): Promise<void> {
    let events: Array<{ id: string; type: string; payload: unknown; attempts: number }>;

    try {
      events = await this.prisma.outboxEvent.findMany({
        where: {
          status: 'PENDING',
          availableAt: { lte: new Date() },
          attempts: { lt: 5 },
        },
        take: 20,
        orderBy: { createdAt: 'asc' },
      });
    } catch (err) {
      this.logger.error('Failed to query outbox', err);
      return;
    }

    for (const event of events) {
      try {
        await this.notifications.handleOrderEvent(
          event.type,
          event.payload as Record<string, unknown>,
        );
        await this.prisma.outboxEvent.update({
          where: { id: event.id },
          data: { status: 'PUBLISHED', publishedAt: new Date() },
        });
      } catch (err) {
        this.logger.error(`Outbox event ${event.id} (${event.type}) failed`, err);
        // Exponential back-off: 10s, 20s, 40s, 80s, 160s
        const delaySecs = Math.pow(2, event.attempts) * 10;
        await this.prisma.outboxEvent.update({
          where: { id: event.id },
          data: {
            attempts: event.attempts + 1,
            availableAt: new Date(Date.now() + delaySecs * 1_000),
          },
        });
      }
    }
  }
}
