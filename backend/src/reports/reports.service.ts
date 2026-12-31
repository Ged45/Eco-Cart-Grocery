import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { OrderStatus } from '@prisma/client';

export interface ReportFilters {
  startDate?: Date;
  endDate?: Date;
  status?: OrderStatus;
  productId?: string;
  categoryId?: string;
  userId?: string;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private validateDateRange(startDate?: Date, endDate?: Date): void {
    if (
      (startDate && Number.isNaN(startDate.getTime())) ||
      (endDate && Number.isNaN(endDate.getTime()))
    ) {
      throw new BadRequestException('Report dates must be valid ISO dates.');
    }
    if (startDate && endDate && startDate > endDate) {
      throw new BadRequestException('startDate must be before endDate');
    }
  }

  private buildOrderWhere(filters: ReportFilters) {
    const { startDate, endDate, status, userId } = filters;
    return {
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
  }

  async getSummary(filters: ReportFilters) {
    this.validateDateRange(filters.startDate, filters.endDate);
    const baseWhere = this.buildOrderWhere(filters);

    const [totalOrders, confirmedOrders, pendingOrders, cancelledOrders, paymentAgg] =
      await Promise.all([
        this.prisma.order.count({ where: baseWhere }),
        this.prisma.order.count({
          where: {
            ...baseWhere,
            status: { in: ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] },
          },
        }),
        this.prisma.order.count({
          where: { ...baseWhere, status: 'PENDING_PAYMENT' },
        }),
        this.prisma.order.count({
          where: { ...baseWhere, status: 'CANCELLED' },
        }),
        this.prisma.paymentTransaction.aggregate({
          where: { status: 'SUCCEEDED', order: baseWhere },
          _sum: { amountCents: true },
          _count: { _all: true },
        }),
      ]);

    const totalRevenueCents = paymentAgg._sum.amountCents ?? 0;
    const paidCount = paymentAgg._count._all;
    const averageOrderValueCents =
      paidCount > 0 ? Math.round(totalRevenueCents / paidCount) : 0;

    // Sales over time — in-memory aggregation from paid orders
    const paidOrders = await this.prisma.order.findMany({
      where: { ...baseWhere, payments: { some: { status: 'SUCCEEDED' } } },
      include: { payments: { where: { status: 'SUCCEEDED' } } },
      orderBy: { createdAt: 'asc' },
    });

    const timeMap = new Map<
      string,
      { date: string; revenueCents: number; orders: number }
    >();
    for (const order of paidOrders) {
      const dateKey = order.createdAt.toISOString().split('T')[0];
      const existing = timeMap.get(dateKey) ?? {
        date: dateKey,
        revenueCents: 0,
        orders: 0,
      };
      existing.revenueCents += order.payments.reduce(
        (s, p) => s + p.amountCents,
        0,
      );
      existing.orders += 1;
      timeMap.set(dateKey, existing);
    }

    return {
      totalOrders,
      confirmedOrders,
      pendingOrders,
      cancelledOrders,
      totalRevenueCents,
      averageOrderValueCents,
      salesOverTime: Array.from(timeMap.values()),
    };
  }

  async getSalesByProduct(filters: ReportFilters, page = 1, limit = 20) {
    this.validateDateRange(filters.startDate, filters.endDate);
    const orderWhere = this.buildOrderWhere(filters);

    const items = await this.prisma.orderItem.findMany({
      where: {
        order: {
          ...orderWhere,
          payments: { some: { status: 'SUCCEEDED' } },
        },
        ...(filters.productId !== undefined && { productId: filters.productId }),
      },
    });

    const map = new Map<
      string,
      {
        productId: string;
        productName: string;
        totalQuantity: number;
        totalRevenueCents: number;
        orderCount: number;
      }
    >();

    for (const item of items) {
      const existing = map.get(item.productId) ?? {
        productId: item.productId,
        productName: item.productName,
        totalQuantity: 0,
        totalRevenueCents: 0,
        orderCount: 0,
      };
      existing.totalQuantity += item.quantity;
      existing.totalRevenueCents += item.unitPriceCents * item.quantity;
      existing.orderCount += 1;
      map.set(item.productId, existing);
    }

    const sorted = Array.from(map.values()).sort(
      (a, b) => b.totalRevenueCents - a.totalRevenueCents,
    );
    const start = (page - 1) * limit;
    return sorted.slice(start, start + limit);
  }

  async getSalesByCategory(filters: ReportFilters) {
    this.validateDateRange(filters.startDate, filters.endDate);
    const orderWhere = this.buildOrderWhere(filters);

    const items = await this.prisma.orderItem.findMany({
      where: {
        order: {
          ...orderWhere,
          payments: { some: { status: 'SUCCEEDED' } },
        },
      },
      include: {
        product: { include: { category: true } },
      },
    });

    const map = new Map<
      string,
      {
        categoryId: string;
        categoryName: string;
        totalRevenueCents: number;
        totalQuantity: number;
      }
    >();

    for (const item of items) {
      if (
        filters.categoryId !== undefined &&
        item.product.categoryId !== filters.categoryId
      )
        continue;

      const key = item.product.categoryId;
      const existing = map.get(key) ?? {
        categoryId: key,
        categoryName: item.product.category.name,
        totalRevenueCents: 0,
        totalQuantity: 0,
      };
      existing.totalRevenueCents += item.unitPriceCents * item.quantity;
      existing.totalQuantity += item.quantity;
      map.set(key, existing);
    }

    return Array.from(map.values()).sort(
      (a, b) => b.totalRevenueCents - a.totalRevenueCents,
    );
  }

  async getDetailedOrders(filters: ReportFilters, page = 1, limit = 50) {
    this.validateDateRange(filters.startDate, filters.endDate);
    const where = this.buildOrderWhere(filters);
    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: {
          user: { select: { id: true, email: true, fullName: true } },
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  category: { select: { name: true } },
                },
              },
            },
          },
          payments: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ]);

    return { orders, total, page, limit };
  }

  async getPaymentReport(filters: ReportFilters) {
    this.validateDateRange(filters.startDate, filters.endDate);
    const orderWhere = this.buildOrderWhere(filters);
    const where = { order: orderWhere };

    const [groups, recentPayments, ordersInRange] = await Promise.all([
      this.prisma.paymentTransaction.groupBy({
        by: ['status'],
        where,
        _count: { _all: true },
        _sum: { amountCents: true },
      }),
      this.prisma.paymentTransaction.findMany({
        where,
        include: {
          order: {
            select: {
              id: true,
              userId: true,
              status: true,
              user: { select: { email: true, fullName: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.order.count({ where: orderWhere }),
    ]);

    const byStatus: Record<string, { count: number; amountCents: number }> = {
      PENDING: { count: 0, amountCents: 0 },
      SUCCEEDED: { count: 0, amountCents: 0 },
      FAILED: { count: 0, amountCents: 0 },
    };
    for (const group of groups) {
      byStatus[group.status] = {
        count: group._count?._all ?? 0,
        amountCents: group._sum?.amountCents ?? 0,
      };
    }

    const resolved = byStatus.SUCCEEDED.count + byStatus.FAILED.count;
    const successRate =
      resolved > 0
        ? Math.round((byStatus.SUCCEEDED.count / resolved) * 100)
        : 0;

    return {
      ordersInRange,
      byStatus,
      successRate,
      recentPayments,
    };
  }
}
