import { Test } from '@nestjs/testing';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { OrdersService } from './orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxService } from '../notifications/outbox.service.js';

describe('OrdersService', () => {
  let service: OrdersService;
  let outbox: { publish: jest.Mock };
  let prisma: {
    order: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      update: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    outbox = { publish: jest.fn().mockResolvedValue(undefined) };
    prisma = {
      order: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: prisma },
        { provide: OutboxService, useValue: outbox },
      ],
    }).compile();
    service = module.get(OrdersService);
  });

  const user = { email: 'a@example.com', fullName: 'Alice' };
  const orderFixture = {
    id: 'order-1',
    userId: 'user-1',
    status: 'CONFIRMED',
    totalCents: 4200,
    currency: 'USD',
    user,
    items: [{ productName: 'Apple', quantity: 2, unitPriceCents: 200 }],
  };

  it('returns the existing order for a repeated idempotency key', async () => {
    prisma.order.findUnique.mockResolvedValue(orderFixture);

    const result = await service.createOrder(
      'user-1',
      [],
      {} as never,
      'idem-1',
    );

    expect(result).toBe(orderFixture);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an order with no items', async () => {
    prisma.order.findUnique.mockResolvedValue(null);
    await expect(
      service.createOrder('user-1', [], {} as never, 'idem-2'),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates the order, reserves stock and publishes order.created in one transaction', async () => {
    prisma.order.findUnique.mockResolvedValue(null);

    const tx = {
      product: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'p1', name: 'Apple', unit: 'kg', priceCents: 200, stock: 50, isActive: true },
        ]),
        update: jest.fn().mockResolvedValue({}),
      },
      order: {
        create: jest.fn().mockResolvedValue(orderFixture),
      },
    };
    prisma.$transaction.mockImplementation(async (fn: (t: typeof tx) => Promise<unknown>) =>
      fn(tx),
    );

    const result = await service.createOrder(
      'user-1',
      [{ productId: 'p1', quantity: 2 }],
      { name: 'Alice', address: '1 St', city: 'C', state: 'S', zip: '000' },
      'idem-3',
    );

    expect(result).toBe(orderFixture);
    expect(tx.product.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { stock: { decrement: 2 } } }),
    );
    expect(outbox.publish).toHaveBeenCalledWith(
      'order.created',
      expect.objectContaining({ orderId: 'order-1', userEmail: 'a@example.com' }),
      tx,
    );
  });

  it('rejects orders referencing unavailable products', async () => {
    prisma.order.findUnique.mockResolvedValue(null);
    const tx = {
      product: { findMany: jest.fn().mockResolvedValue([]) },
    };
    prisma.$transaction.mockImplementation(async (fn: (t: typeof tx) => Promise<unknown>) =>
      fn(tx),
    );

    await expect(
      service.createOrder(
        'user-1',
        [{ productId: 'missing', quantity: 1 }],
        { name: 'A', address: 'B', city: 'C', state: 'S', zip: 'Z' },
        'idem-4',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('denies customers access to another user order', async () => {
    prisma.order.findUnique.mockResolvedValue({ ...orderFixture, userId: 'other' });
    await expect(
      service.getOrderById('order-1', 'user-1', 'CUSTOMER'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFound for a missing order', async () => {
    prisma.order.findUnique.mockResolvedValue(null);
    await expect(
      service.getOrderById('missing', 'user-1', 'ADMIN'),
    ).rejects.toThrow(NotFoundException);
  });

  it('publishes a status event for a supported status change only', async () => {
    prisma.order.findUnique.mockResolvedValue(orderFixture);
    const tx = {
      order: {
        update: jest.fn().mockResolvedValue({ ...orderFixture, status: 'SHIPPED' }),
      },
    };
    prisma.$transaction.mockImplementation(async (fn: (t: typeof tx) => Promise<unknown>) =>
      fn(tx),
    );

    await service.updateOrderStatus('order-1', 'SHIPPED');

    expect(outbox.publish).toHaveBeenCalledWith(
      'order.shipped',
      expect.objectContaining({ orderStatus: 'SHIPPED' }),
      tx,
    );
  });

  it('does not publish an event for an unsupported status', async () => {
    prisma.order.findUnique.mockResolvedValue(orderFixture);
    const tx = {
      order: {
        update: jest.fn().mockResolvedValue({ ...orderFixture, status: 'EXPIRED' }),
      },
    };
    prisma.$transaction.mockImplementation(async (fn: (t: typeof tx) => Promise<unknown>) =>
      fn(tx),
    );

    await service.updateOrderStatus('order-1', 'EXPIRED');
    expect(outbox.publish).not.toHaveBeenCalled();
  });

  it('passes status and date filters to the admin order listing', async () => {
    const start = new Date('2024-01-01');
    await service.getAllOrders({ status: 'DELIVERED', startDate: start });

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'DELIVERED', createdAt: { gte: start } },
      }),
    );
  });
});
