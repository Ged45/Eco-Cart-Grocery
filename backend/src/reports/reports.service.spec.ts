import { Test } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { ReportsService } from './reports.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('ReportsService', () => {
  let service: ReportsService;

  const mockPrisma = {
    order: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    paymentTransaction: {
      aggregate: jest.fn(),
    },
    orderItem: {
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(ReportsService);

    jest.clearAllMocks();
    mockPrisma.order.count.mockResolvedValue(0);
    mockPrisma.paymentTransaction.aggregate.mockResolvedValue({
      _sum: { amountCents: 0 },
      _count: { _all: 0 },
    });
    mockPrisma.order.findMany.mockResolvedValue([]);
    mockPrisma.orderItem.findMany.mockResolvedValue([]);
  });

  it('rejects a date range where start is after end', async () => {
    await expect(
      service.getSummary({
        startDate: new Date('2024-12-01'),
        endDate: new Date('2024-01-01'),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('computes revenue only from SUCCEEDED payments', async () => {
    mockPrisma.order.count.mockResolvedValue(5);
    mockPrisma.paymentTransaction.aggregate.mockResolvedValue({
      _sum: { amountCents: 50000 },
      _count: { _all: 3 },
    });

    const result = await service.getSummary({});

    expect(mockPrisma.paymentTransaction.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'SUCCEEDED', order: {} } }),
    );
    expect(result.totalRevenueCents).toBe(50000);
    expect(result.averageOrderValueCents).toBe(Math.round(50000 / 3));
  });

  it('returns zero average order value when nothing was paid', async () => {
    const result = await service.getSummary({});
    expect(result.totalRevenueCents).toBe(0);
    expect(result.averageOrderValueCents).toBe(0);
  });

  it('builds sales over time from paid orders grouped by day', async () => {
    const day = new Date('2024-05-01T12:00:00Z');
    mockPrisma.order.findMany.mockResolvedValue([
      {
        createdAt: day,
        payments: [{ amountCents: 1000 }, { amountCents: 500 }],
      },
      {
        createdAt: new Date('2024-05-01T18:00:00Z'),
        payments: [{ amountCents: 2500 }],
      },
    ]);

    const result = await service.getSummary({});
    expect(result.salesOverTime).toHaveLength(1);
    expect(result.salesOverTime[0].revenueCents).toBe(4000);
    expect(result.salesOverTime[0].orders).toBe(2);
  });

  it('aggregates sales by product only from paid orders', async () => {
    mockPrisma.orderItem.findMany.mockResolvedValue([
      {
        productId: 'p1',
        productName: 'Apple',
        quantity: 2,
        unitPriceCents: 150,
      },
      {
        productId: 'p1',
        productName: 'Apple',
        quantity: 1,
        unitPriceCents: 150,
      },
      {
        productId: 'p2',
        productName: 'Banana',
        quantity: 3,
        unitPriceCents: 80,
      },
    ]);

    const result = await service.getSalesByProduct({}, 1, 10);

    expect(mockPrisma.orderItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          order: { payments: { some: { status: 'SUCCEEDED' } } },
        }),
      }),
    );
    expect(result[0]).toMatchObject({
      productId: 'p1',
      totalQuantity: 3,
      totalRevenueCents: 450,
    });
    expect(result).toHaveLength(2);
  });

  it('aggregates sales by category and respects categoryId filter', async () => {
    mockPrisma.orderItem.findMany.mockResolvedValue([
      {
        productId: 'p1',
        quantity: 2,
        unitPriceCents: 200,
        product: {
          categoryId: 'c1',
          category: { name: 'Fruits' },
        },
      },
      {
        productId: 'p2',
        quantity: 1,
        unitPriceCents: 300,
        product: {
          categoryId: 'c2',
          category: { name: 'Vegetables' },
        },
      },
    ]);

    const all = await service.getSalesByCategory({});
    expect(all).toHaveLength(2);
    // Sorted by revenue descending: Fruits (2×200) before Vegetables (1×300).
    expect(all[0]).toMatchObject({
      categoryId: 'c1',
      categoryName: 'Fruits',
      totalRevenueCents: 400,
    });
    expect(all[1]).toMatchObject({
      categoryId: 'c2',
      categoryName: 'Vegetables',
      totalRevenueCents: 300,
    });

    const filtered = await service.getSalesByCategory({ categoryId: 'c1' });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].categoryName).toBe('Fruits');
  });

  it('passes combined date/status/user filters to the order queries', async () => {
    const start = new Date('2024-01-01');
    const end = new Date('2024-02-01');

    await service.getDetailedOrders({
      startDate: start,
      endDate: end,
      status: 'DELIVERED',
      userId: 'user-9',
    });

    expect(mockPrisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'DELIVERED',
          userId: 'user-9',
          createdAt: { gte: start, lte: end },
        },
      }),
    );
  });
});
