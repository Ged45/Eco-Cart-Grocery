import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxService } from '../notifications/outbox.service.js';
import type { OrderStatus, Prisma } from '@prisma/client';

export interface ShippingAddress {
  name: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  phone?: string;
}

export interface CreateOrderItem {
  productId: string;
  quantity: number;
}

type OrderWithRelations = {
  id: string;
  userId: string;
  status: string;
  totalCents: number;
  currency: string;
  user: { email: string; fullName: string };
  items: Array<{ productName: string; quantity: number; unitPriceCents: number }>;
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  private buildEventPayload(order: OrderWithRelations) {
    return {
      orderId: order.id,
      userId: order.userId,
      userEmail: order.user.email,
      userFullName: order.user.fullName,
      orderStatus: order.status,
      totalCents: order.totalCents,
      currency: order.currency,
      items: order.items.map((i) => ({
        productName: i.productName,
        quantity: i.quantity,
        unitPriceCents: i.unitPriceCents,
      })),
    };
  }

  async createOrder(
    userId: string,
    items: CreateOrderItem[],
    shippingAddress: ShippingAddress,
    idempotencyKey: string,
  ) {
    // Idempotency check first: a replayed request returns the original order.
    const existing = await this.prisma.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: { items: true, user: true },
    });
    if (existing) return existing;

    if (!items.length)
      throw new BadRequestException('Order must contain at least one item');

    return this.prisma.$transaction(async (tx) => {
      const productIds = items.map((i) => i.productId);
      const products = await tx.product.findMany({
        where: { id: { in: productIds }, isActive: true },
      });

      if (products.length !== productIds.length)
        throw new BadRequestException(
          'One or more products are unavailable or inactive',
        );

      let subtotalCents = 0;
      const orderItems = items.map((item) => {
        const product = products.find((p) => p.id === item.productId)!;
        if (product.stock < item.quantity)
          throw new BadRequestException(
            `Insufficient stock for "${product.name}"`,
          );
        subtotalCents += product.priceCents * item.quantity;
        return {
          productId: product.id,
          productName: product.name,
          unit: product.unit,
          unitPriceCents: product.priceCents,
          quantity: item.quantity,
        };
      });

      const shippingCents = subtotalCents > 5_000 ? 0 : 599;
      const taxCents = Math.round(subtotalCents * 0.08);
      const totalCents = subtotalCents + shippingCents + taxCents;
      const requestHash = Buffer.from(
        JSON.stringify({ items, shippingAddress }),
      ).toString('base64');

      const order = await tx.order.create({
        data: {
          userId,
          subtotalCents,
          shippingCents,
          taxCents,
          totalCents,
          shippingAddress: shippingAddress as object,
          idempotencyKey,
          requestHash,
          items: { create: orderItems },
        },
        include: { items: true, user: true },
      });

      // Reserve stock
      for (const item of items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { decrement: item.quantity } },
        });
      }

      await this.outbox.publish(
        'order.created',
        this.buildEventPayload(order as OrderWithRelations) as Prisma.InputJsonObject,
        tx,
      );

      return order;
    });
  }

  async getUserOrders(userId: string, page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where: { userId },
        include: { items: true, payments: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.order.count({ where: { userId } }),
    ]);
    return { orders, total, page, limit };
  }

  async getOrderById(orderId: string, userId: string, role: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: { include: { product: true } },
        payments: true,
        user: { select: { id: true, email: true, fullName: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (role !== 'ADMIN' && order.userId !== userId)
      throw new ForbiddenException('Access denied');
    return order;
  }

  async updateOrderStatus(orderId: string, status: OrderStatus) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
    });
    if (!order) throw new NotFoundException('Order not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.update({
        where: { id: orderId },
        data: { status },
        include: { items: true, user: true },
      });

      const eventType = `order.${status.toLowerCase().replace(/_/g, '.')}`;
      const knownEvents = new Set([
        'order.confirmed',
        'order.processing',
        'order.shipped',
        'order.delivered',
        'order.cancelled',
      ]);
      if (knownEvents.has(eventType)) {
        await this.outbox.publish(
          eventType,
          this.buildEventPayload(updated as unknown as OrderWithRelations) as Prisma.InputJsonObject,
          tx,
        );
      }

      return updated;
    });
  }

  async getAllOrders(filters: {
    status?: OrderStatus;
    userId?: string;
    startDate?: Date;
    endDate?: Date;
    page?: number;
    limit?: number;
  }) {
    const { status, userId, startDate, endDate, page = 1, limit = 20 } = filters;
    const where = {
      ...(status !== undefined && { status }),
      ...(userId !== undefined && { userId }),
      ...((startDate ?? endDate)
        ? {
            createdAt: {
              ...(startDate && { gte: startDate }),
              ...(endDate && { lte: endDate }),
            },
          }
        : {}),
    };
    const skip = (page - 1) * limit;
    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: {
          items: true,
          payments: true,
          user: { select: { id: true, email: true, fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { orders, total, page, limit };
  }
}
