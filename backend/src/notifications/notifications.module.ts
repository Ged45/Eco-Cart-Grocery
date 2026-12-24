import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service.js';
import { BrevoEmailService } from './brevo-email.service.js';
import { OutboxService } from './outbox.service.js';
import { OutboxProcessor } from './outbox.processor.js';
import { NotificationsController } from './notifications.controller.js';

@Module({
  providers: [
    NotificationsService,
    BrevoEmailService,
    OutboxService,
    OutboxProcessor,
  ],
  controllers: [NotificationsController],
  exports: [NotificationsService, OutboxService],
})
export class NotificationsModule {}
