import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '@prisma/client';

@Injectable()
export class OutboxService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Write an outbox event inside the same transaction as the triggering
   * database write so the event is only persisted when that write commits.
   */
  async publish(
    type: string,
    payload: Prisma.InputJsonObject,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.outboxEvent.create({
      data: { type, payload },
    });
  }
}
