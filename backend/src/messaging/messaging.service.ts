import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import amqp, { Channel, ChannelModel } from 'amqplib';
import { randomUUID } from 'node:crypto';
import type {
  CatalogueRoutingKey,
  DomainEventEnvelope,
} from './events.types';

@Injectable()
export class MessagingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MessagingService.name);
  private connection: ChannelModel | null = null;
  private channel: Channel | null = null;
  private readonly exchange: string;
  private readonly enabled: boolean;

  constructor() {
    this.exchange = process.env.RABBITMQ_EXCHANGE ?? 'ecocart.events';
    this.enabled =
      Boolean(process.env.RABBITMQ_URL) &&
      (process.env.RABBITMQ_ENABLED ?? 'true') !== 'false';
  }

  async onModuleInit(): Promise<void> {
    if (!this.enabled || !process.env.RABBITMQ_URL) {
      this.logger.log(
        'RabbitMQ publisher disabled (no RABBITMQ_URL or RABBITMQ_ENABLED=false)',
      );
      return;
    }

    try {
      this.connection = await amqp.connect(process.env.RABBITMQ_URL);
      this.connection.on('error', (err) => {
        this.logger.warn(`RabbitMQ connection warning: ${err.message}`);
      });

      this.channel = await this.connection.createChannel();
      await this.channel.assertExchange(this.exchange, 'topic', {
        durable: true,
      });

      this.logger.log(`Connected to RabbitMQ exchange "${this.exchange}"`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `RabbitMQ unavailable at startup; continuing without broker (${msg})`,
      );
      this.channel = null;
      this.connection = null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
    this.channel = null;
    this.connection = null;
  }

  buildEnvelope<T>(
    eventType: CatalogueRoutingKey,
    data: T,
  ): DomainEventEnvelope<T> {
    return {
      eventId: randomUUID(),
      eventType,
      occurredAt: new Date().toISOString(),
      producer: 'product-catalogue-module',
      version: 1,
      data,
    };
  }

  async publishEvent<T>(
    routingKey: CatalogueRoutingKey,
    data: T,
  ): Promise<{ published: boolean; envelope: DomainEventEnvelope<T> }> {
    const envelope = this.buildEnvelope(routingKey, data);

    if (!this.channel) {
      this.logger.debug(
        `RabbitMQ channel unavailable; skipped publishing ${routingKey}`,
      );
      return { published: false, envelope };
    }

    try {
      const published = this.channel.publish(
        this.exchange,
        routingKey,
        Buffer.from(JSON.stringify(envelope)),
        {
          contentType: 'application/json',
          persistent: true,
          messageId: envelope.eventId,
          timestamp: Math.floor(Date.now() / 1000),
        },
      );
      return { published, envelope };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed to publish ${routingKey}: ${msg}`);
      return { published: false, envelope };
    }
  }

  getStatus(): 'up' | 'down' | 'disabled' {
    if (!this.enabled) return 'disabled';
    return this.channel ? 'up' : 'down';
  }
}
