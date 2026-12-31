import { Module } from '@nestjs/common';
import { BrevoEmailService } from './brevo-email.service';
import {
  AdminNotificationsController,
  NotificationsController,
} from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { OutboxProcessor } from './outbox.processor';
import { OutboxService } from './outbox.service';

@Module({
  providers: [
    NotificationsService,
    BrevoEmailService,
    OutboxService,
    OutboxProcessor,
  ],
  controllers: [NotificationsController, AdminNotificationsController],
  exports: [
    NotificationsService,
    BrevoEmailService,
    OutboxService,
    OutboxProcessor,
  ],
})
export class NotificationsModule {}
