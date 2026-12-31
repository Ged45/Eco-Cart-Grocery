import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

const MAX_ATTEMPTS = 5;

/**
 * Polls the OutboxEvent table every 5 seconds and processes pending events.
 * This is the transactional-outbox consumer for the Notification component.
 * Retries use exponential back-off (10s, 20s, 40s, 80s) up to 5 attempts.
 * RabbitMQ remains the transport for catalogue events; notification delivery
 * also works when the broker is offline because the outbox is the source of
 * truth.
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
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.OUTBOX_PROCESSOR_ENABLED === 'false'
    ) {
      return;
    }
    this.timer = setInterval(() => void this.processPending(), 5_000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async processPending(): Promise<void> {
    let events: Array<{
      id: string;
      type: string;
      payload: unknown;
      attempts: number;
    }>;

    try {
      events = await this.prisma.outboxEvent.findMany({
        where: {
          status: 'PENDING',
          availableAt: { lte: new Date() },
          attempts: { lt: MAX_ATTEMPTS },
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
          (event.payload ?? {}) as Record<string, unknown>,
        );
        await this.prisma.outboxEvent.update({
          where: { id: event.id },
          data: { status: 'PUBLISHED', publishedAt: new Date() },
        });
      } catch (err) {
        this.logger.error(`Outbox event ${event.id} (${event.type}) failed`, err);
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
