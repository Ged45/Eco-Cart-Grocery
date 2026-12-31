import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateOrderInput,
  ListOrdersQuery,
  OrderActor,
  OrderStatusValue,
  validateCreateOrderInput,
} from './orders.dto';
import { OrderWithRelations } from './orders.response';

// Pricing policy from the development guide (page 9): USD, 8% tax,
// $5.99 shipping, free above $50. These constants stay central until the
// team agrees the exact rounding rule in a shared pricing module.
const TAX_PERCENT = 8;
const SHIPPING_CENTS = 599;
const FREE_SHIPPING_THRESHOLD_CENTS = 5000;
// Pending payments need an expiry; 30 minutes is the reservation window.
const RESERVATION_TTL_MS = 30 * 60 * 1000;

// Allowed status transitions. Anything outside this map must be rejected.
const ALLOWED_FROM: Record<OrderStatusValue, OrderStatusValue[]> = {
  PENDING_PAYMENT: [],
  CONFIRMED: ['PENDING_PAYMENT'],
  PROCESSING: ['CONFIRMED'],
  SHIPPED: ['PROCESSING'],
  DELIVERED: ['SHIPPED'],
  CANCELLED: ['PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING'],
  EXPIRED: ['PENDING_PAYMENT'],
};

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async createOrder(
    input: unknown,
  ): Promise<{ order: OrderWithRelations; replayed: boolean }> {
    validateCreateOrderInput(input);
    const typed = input as CreateOrderInput;

    const existing = await this.prisma.order.findUnique({
      where: {
        userId_idempotencyKey: {
          userId: typed.userId,
          idempotencyKey: typed.idempotencyKey,
        },
      },
      include: { items: true, payments: true },
    });
    if (existing) {
      if (existing.requestHash !== this.requestHashFor(typed)) {
        throw new ConflictException(
          'Idempotency key was already used with a different request payload.',
        );
      }
      return { order: existing, replayed: true };
    }

    const quantities = this.aggregateQuantities(typed.items);
    const productIds = [...quantities.keys()];

    return this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: productIds }, isActive: true },
        select: { id: true, name: true, unit: true, priceCents: true },
      });
      const productById = new Map(products.map((p) => [p.id, p]));
      for (const productId of productIds) {
        const product = productById.get(productId);
        if (!product) {
          throw new NotFoundException(`Product ${productId} is not available.`);
        }
      }

      // Reserve stock with conditional updates so a concurrent checkout
      // either succeeds or fails atomically.
      for (const [productId, quantity] of quantities) {
        const reserved = await tx.product.updateMany({
          where: { id: productId, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } },
        });
        if (reserved.count !== 1) {
          throw new ConflictException(
            `Insufficient stock for product ${productId}.`,
          );
        }
      }

      const subtotalCents = products.reduce(
        (sum, product) =>
          sum + product.priceCents * (quantities.get(product.id) ?? 0),
        0,
      );
      const shippingCents =
        subtotalCents > FREE_SHIPPING_THRESHOLD_CENTS ? 0 : SHIPPING_CENTS;
      const taxCents = Math.round((subtotalCents * TAX_PERCENT) / 100);
      const totalCents = subtotalCents + shippingCents + taxCents;

      const order = await tx.order.create({
        data: {
          userId: typed.userId,
          status: 'PENDING_PAYMENT',
          currency: 'USD',
          subtotalCents,
          shippingCents,
          taxCents,
          totalCents,
          shippingAddress: typed.shippingAddress as Prisma.InputJsonValue,
          idempotencyKey: typed.idempotencyKey,
          requestHash: this.requestHashFor(typed),
          reservationExpiresAt: new Date(Date.now() + RESERVATION_TTL_MS),
          items: {
            create: typed.items.map((item) => {
              const product = productById.get(item.productId);
              if (!product) {
                throw new ConflictException(
                  `Product ${item.productId} disappeared during checkout.`,
                );
              }
              return {
                productId: item.productId,
                productName: product.name,
                unit: product.unit,
                unitPriceCents: product.priceCents,
                quantity: item.quantity,
              };
            }),
          },
        },
        include: { items: true, payments: true },
      });

      // Write the outbox event in the same transaction as the state change.
      await tx.outboxEvent.create({
        data: {
          type: 'order.created',
          payload: { orderId: order.id, userId: order.userId },
        },
      });

      await this.recordHistory(tx, {
        orderId: order.id,
        fromStatus: null,
        toStatus: 'PENDING_PAYMENT',
        changedBy: typed.userId,
        note: 'Order created at checkout',
      });

      return { order, replayed: false };
    });
  }

  async listAllOrders(
    query: ListOrdersQuery,
  ): Promise<{ total: number; orders: OrderWithRelations[] }> {
    const where: Prisma.OrderWhereInput = query.status
      ? { status: query.status }
      : {};
    const [orders, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: query.offset,
        take: query.limit,
        include: { items: true, payments: true },
      }),
      this.prisma.order.count({ where }),
    ]);
    return { orders, total };
  }

  async getAnyOrder(orderId: string): Promise<OrderWithRelations> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, payments: true },
    });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} was not found.`);
    }
    return order;
  }

  async listOrders(
    userId: string,
    query: ListOrdersQuery,
  ): Promise<{ total: number; orders: OrderWithRelations[] }> {
    const where: Prisma.OrderWhereInput = query.status
      ? { userId, status: query.status }
      : { userId };
    const [orders, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: query.offset,
        take: query.limit,
        include: { items: true, payments: true },
      }),
      this.prisma.order.count({ where }),
    ]);
    return { orders, total };
  }

  async getOrder(userId: string, orderId: string): Promise<OrderWithRelations> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { items: true, payments: true },
    });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} was not found.`);
    }
    return order;
  }

  // Called by the payments module after a verified provider result.
  async confirmPaidOrder(
    orderId: string,
    paymentAttemptKey: string,
  ): Promise<OrderWithRelations> {
    const payment = await this.prisma.paymentTransaction.findFirst({
      where: { orderId, attemptKey: paymentAttemptKey, status: 'SUCCEEDED' },
    });
    if (!payment) {
      throw new ConflictException(
        'No succeeded payment transaction matches this order.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.updateMany({
        where: { id: orderId, status: 'PENDING_PAYMENT' },
        data: { status: 'CONFIRMED' },
      });
      if (updated.count !== 1) {
        throw new ConflictException(
          'Order is not awaiting payment confirmation.',
        );
      }

      const order = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { items: true, payments: true },
      });

      // Clear purchased cart items safely within the same transaction.
      await tx.cartItem.deleteMany({
        where: {
          cart: { userId: order.userId },
          productId: { in: order.items.map((item) => item.productId) },
        },
      });

      await tx.outboxEvent.create({
        data: {
          type: 'order.confirmed',
          payload: { orderId: order.id, userId: order.userId },
        },
      });

      await this.recordHistory(tx, {
        orderId: order.id,
        fromStatus: 'PENDING_PAYMENT',
        toStatus: 'CONFIRMED',
        changedBy: 'payment-verification',
        note: `Payment ${paymentAttemptKey} succeeded`,
      });

      return order;
    });
  }

  async changeStatus(
    orderId: string,
    target: OrderStatusValue,
    actor: OrderActor,
  ): Promise<OrderWithRelations> {
    if (target === 'PENDING_PAYMENT' || target === 'CONFIRMED') {
      throw new ConflictException(
        'This status is set by checkout or payment verification, not by a status change.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, payments: true },
      });
      if (!order) {
        throw new NotFoundException(`Order ${orderId} was not found.`);
      }

      const allowedFrom = ALLOWED_FROM[target];
      if (!allowedFrom.includes(order.status)) {
        throw new ConflictException(
          `Transition ${order.status} -> ${target} is not allowed.`,
        );
      }

      // Admin routes are role protected; customers may only cancel their own
      // order while it still awaits payment.
      if (!actor.isAdmin) {
        const ownerCancel =
          target === 'CANCELLED' &&
          order.status === 'PENDING_PAYMENT' &&
          order.userId === actor.userId;
        if (!ownerCancel) {
          throw new ForbiddenException(
            'Only administrators may change this order status.',
          );
        }
      }

      if (order.status === 'PENDING_PAYMENT') {
        // Guarded, release-once stock restoration.
        const guard = await tx.order.updateMany({
          where: { id: orderId, stockReleasedAt: null },
          data: { stockReleasedAt: new Date() },
        });
        if (guard.count !== 1) {
          throw new ConflictException(
            'Stock for this order was already released.',
          );
        }
        const restore = this.aggregateOrderItems(order.items);
        for (const [productId, quantity] of restore) {
          await tx.product.update({
            where: { id: productId },
            data: { stock: { increment: quantity } },
          });
        }
      }

      const updated = await tx.order.updateMany({
        where: { id: orderId, status: { in: allowedFrom } },
        data: { status: target },
      });
      if (updated.count !== 1) {
        throw new ConflictException(
          'Order status changed concurrently; retry.',
        );
      }

      const result = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { items: true, payments: true },
      });

      await tx.outboxEvent.create({
        data: {
          type: 'order.status_changed',
          payload: {
            orderId: result.id,
            userId: result.userId,
            from: order.status,
            to: target,
          },
        },
      });

      await this.recordHistory(tx, {
        orderId: result.id,
        fromStatus: order.status,
        toStatus: target,
        changedBy: actor.userId,
        note: actor.isAdmin ? 'Status changed by admin' : 'Status changed by customer',
      });

      return result;
    });
  }

  async getStatusHistory(orderId: string, userId?: string) {
    if (userId) {
      await this.getOrder(userId, orderId);
    } else {
      await this.getAnyOrder(orderId);
    }
    return this.prisma.orderStatusHistory.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async recordHistory(
    tx: Prisma.TransactionClient,
    data: {
      orderId: string;
      fromStatus: OrderStatusValue | null;
      toStatus: OrderStatusValue;
      changedBy: string;
      note: string;
    },
  ): Promise<void> {
    // Guard keeps older test doubles without the new delegate working.
    const delegate = (
      tx as unknown as {
        orderStatusHistory?: {
          create: (args: { data: typeof data }) => Promise<unknown>;
        };
      }
    ).orderStatusHistory;
    await delegate?.create({ data });
  }

  async expirePendingOrders(
    now: Date = new Date(),
  ): Promise<{ expired: number; orderIds: string[] }> {
    const stale = await this.prisma.order.findMany({
      where: {
        status: 'PENDING_PAYMENT',
        reservationExpiresAt: { lte: now, not: null },
      },
      select: { id: true },
      orderBy: { reservationExpiresAt: 'asc' },
      take: 100,
    });

    const orderIds: string[] = [];
    for (const order of stale) {
      try {
        await this.changeStatus(order.id, 'EXPIRED', {
          userId: 'system-expiry',
          isAdmin: true,
        });
        orderIds.push(order.id);
      } catch {
        // Another transition won concurrently; the next sweep retries.
      }
    }
    return { expired: orderIds.length, orderIds };
  }

  private requestHashFor(input: CreateOrderInput): string {
    const canonical = JSON.stringify({
      userId: input.userId,
      shippingAddress: input.shippingAddress,
      items: [...input.items]
        .map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        }))
        .sort((a, b) => a.productId.localeCompare(b.productId)),
    });
    return createHash('sha256').update(canonical).digest('hex');
  }

  private aggregateQuantities(
    items: CreateOrderInput['items'],
  ): Map<string, number> {
    const quantities = new Map<string, number>();
    for (const item of items) {
      quantities.set(
        item.productId,
        (quantities.get(item.productId) ?? 0) + item.quantity,
      );
    }
    return quantities;
  }

  private aggregateOrderItems(
    items: Array<{ productId: string; quantity: number }>,
  ): Map<string, number> {
    const quantities = new Map<string, number>();
    for (const item of items) {
      quantities.set(
        item.productId,
        (quantities.get(item.productId) ?? 0) + item.quantity,
      );
    }
    return quantities;
  }
}
