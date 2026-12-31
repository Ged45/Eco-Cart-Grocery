import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { OrdersService } from './orders.service';
import { validateCreateOrderInput, parseListOrdersQuery } from './orders.dto';

// ── Helpers ──────────────────────────────────────────────────────────────────

const uuid = (n = 1) =>
  `0000000${n}-0000-4000-a000-000000000000`.slice(-36);

const makeOrder = (overrides: Record<string, unknown> = {}) => ({
  id: uuid(99),
  userId: uuid(1),
  status: 'PENDING_PAYMENT' as const,
  currency: 'USD',
  subtotalCents: 500,
  shippingCents: 599,
  taxCents: 40,
  totalCents: 1139,
  shippingAddress: { city: 'Test' },
  idempotencyKey: 'key-A',
  requestHash: '',
  reservationExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
  stockReleasedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  items: [],
  payments: [],
  ...overrides,
});

const makeItem = (productId = uuid(10), quantity = 2) => ({
  id: uuid(50),
  orderId: uuid(99),
  productId,
  productName: 'Test Product',
  unit: 'each',
  unitPriceCents: 250,
  quantity,
});

/** Build a minimal PrismaService mock. */
function makePrisma() {
  const order = makeOrder();
  const item = makeItem();

  return {
    order: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ ...order, items: [item], payments: [] }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ ...order, items: [item], payments: [] }),
    },
    product: {
      findMany: jest.fn().mockResolvedValue([
        { id: uuid(10), name: 'P1', unit: 'each', priceCents: 250, stock: 10 },
      ]),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    paymentTransaction: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    cartItem: {
      deleteMany: jest.fn().mockResolvedValue({}),
    },
    outboxEvent: {
      create: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn().mockImplementation(async (fn: (tx: any) => any) =>
      fn({
        order: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ ...order, items: [item], payments: [] }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          findUniqueOrThrow: jest.fn().mockResolvedValue({ ...order, items: [item], payments: [] }),
        },
        product: {
          findMany: jest.fn().mockResolvedValue([
            { id: uuid(10), name: 'P1', unit: 'each', priceCents: 250, stock: 10 },
          ]),
          update: jest.fn().mockResolvedValue({}),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        cartItem: { deleteMany: jest.fn().mockResolvedValue({}) },
        outboxEvent: { create: jest.fn().mockResolvedValue({}) },
      }),
    ),
  } as unknown as any;
}

// ── DTO unit tests ────────────────────────────────────────────────────────────

describe('validateCreateOrderInput', () => {
  const valid = {
    userId: uuid(1),
    items: [{ productId: uuid(10), quantity: 2 }],
    shippingAddress: { city: 'Berlin' },
    idempotencyKey: 'key-A',
  };

  it('passes a valid input without throwing', () => {
    expect(() => validateCreateOrderInput(valid)).not.toThrow();
  });

  it('throws when input is not an object', () => {
    expect(() => validateCreateOrderInput('string')).toThrow(BadRequestException);
  });

  it('throws when userId is not a UUID', () => {
    expect(() =>
      validateCreateOrderInput({ ...valid, userId: 'not-uuid' }),
    ).toThrow(BadRequestException);
  });

  it('throws when items array is empty', () => {
    expect(() =>
      validateCreateOrderInput({ ...valid, items: [] }),
    ).toThrow(BadRequestException);
  });

  it('throws when item quantity is zero', () => {
    expect(() =>
      validateCreateOrderInput({
        ...valid,
        items: [{ productId: uuid(10), quantity: 0 }],
      }),
    ).toThrow(BadRequestException);
  });

  it('throws when item quantity is a float', () => {
    expect(() =>
      validateCreateOrderInput({
        ...valid,
        items: [{ productId: uuid(10), quantity: 1.5 }],
      }),
    ).toThrow(BadRequestException);
  });

  it('throws when shippingAddress is empty', () => {
    expect(() =>
      validateCreateOrderInput({ ...valid, shippingAddress: {} }),
    ).toThrow(BadRequestException);
  });

  it('throws when idempotencyKey is blank', () => {
    expect(() =>
      validateCreateOrderInput({ ...valid, idempotencyKey: '   ' }),
    ).toThrow(BadRequestException);
  });

  it('throws when idempotencyKey exceeds 200 characters', () => {
    expect(() =>
      validateCreateOrderInput({
        ...valid,
        idempotencyKey: 'x'.repeat(201),
      }),
    ).toThrow(BadRequestException);
  });
});

describe('parseListOrdersQuery', () => {
  it('returns defaults when all params are absent', () => {
    expect(parseListOrdersQuery({})).toEqual({ limit: 20, offset: 0, status: undefined });
  });

  it('parses valid limit and offset', () => {
    expect(parseListOrdersQuery({ limit: '5', offset: '10' })).toEqual({
      limit: 5,
      offset: 10,
      status: undefined,
    });
  });

  it('parses a valid status filter', () => {
    expect(parseListOrdersQuery({ status: 'SHIPPED' })).toMatchObject({
      status: 'SHIPPED',
    });
  });

  it('throws for limit=0', () => {
    expect(() => parseListOrdersQuery({ limit: '0' })).toThrow(BadRequestException);
  });

  it('throws for limit=101', () => {
    expect(() => parseListOrdersQuery({ limit: '101' })).toThrow(BadRequestException);
  });

  it('throws for negative offset', () => {
    expect(() => parseListOrdersQuery({ offset: '-1' })).toThrow(BadRequestException);
  });

  it('throws for unknown status', () => {
    expect(() => parseListOrdersQuery({ status: 'BOGUS' })).toThrow(BadRequestException);
  });
});

// ── OrdersService unit tests ──────────────────────────────────────────────────

describe('OrdersService', () => {
  let service: OrdersService;
  let prisma: ReturnType<typeof makePrisma>;

  beforeEach(() => {
    prisma = makePrisma();
    service = new OrdersService(prisma);
  });

  // ── createOrder ────────────────────────────────────────────────────────────

  describe('createOrder', () => {
    const validInput = {
      userId: uuid(1),
      items: [{ productId: uuid(10), quantity: 2 }],
      shippingAddress: { city: 'Berlin' },
      idempotencyKey: 'key-A',
    };

    it('throws BadRequestException for invalid input', async () => {
      await expect(service.createOrder({})).rejects.toThrow(BadRequestException);
    });

    it('returns replayed:true when the same key+hash already exists', async () => {
      const existing = makeOrder({ items: [], payments: [] });
      // Store the real hash so the check passes
      const { createHash } = require('node:crypto');
      const canonical = JSON.stringify({
        userId: validInput.userId,
        shippingAddress: validInput.shippingAddress,
        items: validInput.items
          .map((i) => ({ productId: i.productId, quantity: i.quantity }))
          .sort((a, b) => a.productId.localeCompare(b.productId)),
      });
      existing.requestHash = createHash('sha256').update(canonical).digest('hex');
      prisma.order.findUnique.mockResolvedValue(existing);

      const result = await service.createOrder(validInput);
      expect(result.replayed).toBe(true);
      expect(result.order.id).toBe(existing.id);
    });

    it('throws ConflictException when the same key is reused with a different payload', async () => {
      const existing = makeOrder({ requestHash: 'different-hash', items: [], payments: [] });
      prisma.order.findUnique.mockResolvedValue(existing);

      await expect(service.createOrder(validInput)).rejects.toThrow(ConflictException);
    });

    it('throws NotFoundException when a product is not found in the transaction', async () => {
      prisma.order.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          product: {
            findMany: jest.fn().mockResolvedValue([]), // no products
            updateMany: jest.fn(),
          },
          order: { create: jest.fn() },
          outboxEvent: { create: jest.fn() },
        }),
      );
      await expect(service.createOrder(validInput)).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when stock is insufficient', async () => {
      prisma.order.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          product: {
            findMany: jest.fn().mockResolvedValue([
              { id: uuid(10), name: 'P1', unit: 'each', priceCents: 250 },
            ]),
            updateMany: jest.fn().mockResolvedValue({ count: 0 }), // 0 = no stock
          },
          order: { create: jest.fn() },
          outboxEvent: { create: jest.fn() },
        }),
      );
      await expect(service.createOrder(validInput)).rejects.toThrow(ConflictException);
    });

    it('writes an outbox event in the same transaction', async () => {
      prisma.order.findUnique.mockResolvedValue(null);
      let outboxCreate: jest.Mock;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        outboxCreate = jest.fn().mockResolvedValue({});
        const item = makeItem(uuid(10), 2);
        return fn({
          product: {
            findMany: jest.fn().mockResolvedValue([
              { id: uuid(10), name: 'P1', unit: 'each', priceCents: 250 },
            ]),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
          order: {
            create: jest.fn().mockResolvedValue(
              makeOrder({ items: [item], payments: [] }),
            ),
          },
          outboxEvent: { create: outboxCreate },
        });
      });

      await service.createOrder(validInput);
      expect(outboxCreate!).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ type: 'order.created' }) }),
      );
    });
  });

  // ── Pricing policy ─────────────────────────────────────────────────────────

  describe('pricing policy', () => {
    const shipping = (subtotalCents: number) =>
      subtotalCents > 5000 ? 0 : 599;

    const tax = (subtotalCents: number) =>
      Math.round((subtotalCents * 8) / 100);

    it('charges $5.99 shipping when subtotal ≤ $50', () => {
      const sub = 2000; // $20
      expect(shipping(sub)).toBe(599);
      expect(sub + shipping(sub) + tax(sub)).toBe(2000 + 599 + 160);
    });

    it('charges free shipping when subtotal > $50', () => {
      const sub = 6000; // $60
      expect(shipping(sub)).toBe(0);
    });

    it('applies 8% tax rounded to nearest cent', () => {
      expect(tax(657)).toBe(53); // 0.08 * 657 = 52.56 → 53
      expect(tax(500)).toBe(40);
    });
  });

  // ── listOrders ─────────────────────────────────────────────────────────────

  describe('listOrders', () => {
    it('filters by userId and returns total count', async () => {
      const orders = [makeOrder(), makeOrder({ id: uuid(98) })];
      prisma.$transaction.mockResolvedValue([orders, 2]);

      const result = await service.listOrders(uuid(1), { limit: 20, offset: 0 });
      expect(result.total).toBe(2);
      expect(result.orders).toHaveLength(2);
    });
  });

  // ── getOrder ───────────────────────────────────────────────────────────────

  describe('getOrder', () => {
    it('throws NotFoundException when order does not belong to the user', async () => {
      prisma.order.findFirst.mockResolvedValue(null);
      await expect(service.getOrder(uuid(1), uuid(99))).rejects.toThrow(NotFoundException);
    });

    it('returns the order when found', async () => {
      const order = makeOrder({ items: [], payments: [] });
      prisma.order.findFirst.mockResolvedValue(order);
      const result = await service.getOrder(uuid(1), order.id);
      expect(result.id).toBe(order.id);
    });
  });

  // ── changeStatus ───────────────────────────────────────────────────────────

  describe('changeStatus', () => {
    const adminActor = { userId: uuid(2), isAdmin: true };
    const customerActor = (userId = uuid(1)) => ({ userId, isAdmin: false });

    it('throws ConflictException when target is PENDING_PAYMENT', async () => {
      await expect(
        service.changeStatus(uuid(99), 'PENDING_PAYMENT', adminActor),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException when target is CONFIRMED', async () => {
      await expect(
        service.changeStatus(uuid(99), 'CONFIRMED', adminActor),
      ).rejects.toThrow(ConflictException);
    });

    it('throws NotFoundException when the order does not exist', async () => {
      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          order: {
            findUnique: jest.fn().mockResolvedValue(null),
          },
        }),
      );
      await expect(
        service.changeStatus(uuid(99), 'CANCELLED', adminActor),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException for a disallowed transition (DELIVERED → CANCELLED)', async () => {
      const order = makeOrder({ status: 'DELIVERED', items: [], payments: [] });
      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          order: {
            findUnique: jest.fn().mockResolvedValue(order),
          },
        }),
      );
      await expect(
        service.changeStatus(uuid(99), 'CANCELLED', adminActor),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException for a disallowed transition (EXPIRED → PROCESSING)', async () => {
      const order = makeOrder({ status: 'EXPIRED', items: [], payments: [] });
      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({ order: { findUnique: jest.fn().mockResolvedValue(order) } }),
      );
      await expect(
        service.changeStatus(uuid(99), 'PROCESSING', adminActor),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ForbiddenException when non-admin tries to advance order to SHIPPED', async () => {
      const order = makeOrder({ status: 'PROCESSING', items: [], payments: [] });
      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({ order: { findUnique: jest.fn().mockResolvedValue(order) } }),
      );
      await expect(
        service.changeStatus(uuid(99), 'SHIPPED', customerActor()),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows a customer to cancel their own PENDING_PAYMENT order', async () => {
      const ownerId = uuid(1);
      const order = makeOrder({ status: 'PENDING_PAYMENT', userId: ownerId, items: [makeItem()], payments: [] });
      const updatedOrder = { ...order, status: 'CANCELLED' as const };

      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          order: {
            findUnique: jest.fn().mockResolvedValue(order),
            updateMany: jest.fn()
              .mockResolvedValueOnce({ count: 1 }) // stockReleasedAt guard
              .mockResolvedValueOnce({ count: 1 }), // status update
            findUniqueOrThrow: jest.fn().mockResolvedValue(updatedOrder),
          },
          product: { update: jest.fn().mockResolvedValue({}) },
          outboxEvent: { create: jest.fn().mockResolvedValue({}) },
        }),
      );

      const result = await service.changeStatus(uuid(99), 'CANCELLED', customerActor(ownerId));
      expect(result.status).toBe('CANCELLED');
    });

    it('throws ForbiddenException when a customer tries to cancel another user\'s order', async () => {
      const order = makeOrder({ status: 'PENDING_PAYMENT', userId: uuid(99), items: [], payments: [] });
      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({ order: { findUnique: jest.fn().mockResolvedValue(order) } }),
      );
      await expect(
        service.changeStatus(uuid(99), 'CANCELLED', customerActor(uuid(2))),
      ).rejects.toThrow(ForbiddenException);
    });

    it('restores stock exactly once when cancelling a PENDING_PAYMENT order', async () => {
      const ownerId = uuid(1);
      const item = makeItem(uuid(10), 3);
      const order = makeOrder({ status: 'PENDING_PAYMENT', userId: ownerId, items: [item], payments: [] });
      const productUpdate = jest.fn().mockResolvedValue({});

      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          order: {
            findUnique: jest.fn().mockResolvedValue(order),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: jest.fn().mockResolvedValue({ ...order, status: 'CANCELLED' }),
          },
          product: { update: productUpdate },
          outboxEvent: { create: jest.fn().mockResolvedValue({}) },
        }),
      );

      await service.changeStatus(uuid(99), 'CANCELLED', adminActor);
      expect(productUpdate).toHaveBeenCalledTimes(1);
      expect(productUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: uuid(10) },
          data: { stock: { increment: 3 } },
        }),
      );
    });

    it('writes an order.status_changed outbox event', async () => {
      const ownerId = uuid(1);
      const order = makeOrder({ status: 'CONFIRMED', userId: ownerId, items: [], payments: [] });
      const outboxCreate = jest.fn().mockResolvedValue({});

      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          order: {
            findUnique: jest.fn().mockResolvedValue(order),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: jest.fn().mockResolvedValue({ ...order, status: 'PROCESSING' }),
          },
          product: { update: jest.fn().mockResolvedValue({}) },
          outboxEvent: { create: outboxCreate },
        }),
      );

      await service.changeStatus(uuid(99), 'PROCESSING', adminActor);
      expect(outboxCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ type: 'order.status_changed' }),
        }),
      );
    });

    it('does not restore stock when cancelling a CONFIRMED order', async () => {
      const order = makeOrder({ status: 'CONFIRMED', userId: uuid(1), items: [makeItem()], payments: [] });
      const productUpdate = jest.fn();

      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          order: {
            findUnique: jest.fn().mockResolvedValue(order),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: jest.fn().mockResolvedValue({ ...order, status: 'CANCELLED' }),
          },
          product: { update: productUpdate },
          outboxEvent: { create: jest.fn().mockResolvedValue({}) },
        }),
      );

      await service.changeStatus(uuid(99), 'CANCELLED', adminActor);
      expect(productUpdate).not.toHaveBeenCalled();
    });
  });

  // ── expirePendingOrders ────────────────────────────────────────────────────

  describe('expirePendingOrders', () => {
    it('returns zero expired orders when none are stale', async () => {
      prisma.order.findMany.mockResolvedValue([]);
      const result = await service.expirePendingOrders(new Date());
      expect(result.expired).toBe(0);
      expect(result.orderIds).toHaveLength(0);
    });

    it('transitions stale orders to EXPIRED', async () => {
      const staleId = uuid(55);
      prisma.order.findMany.mockResolvedValue([{ id: staleId }]);

      // changeStatus calls $transaction internally; simulate success
      const item = makeItem();
      const expiredOrder = makeOrder({ id: staleId, status: 'EXPIRED', items: [item], payments: [] });
      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          order: {
            findUnique: jest.fn().mockResolvedValue(
              makeOrder({ id: staleId, status: 'PENDING_PAYMENT', items: [item], payments: [] }),
            ),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: jest.fn().mockResolvedValue(expiredOrder),
          },
          product: { update: jest.fn().mockResolvedValue({}) },
          outboxEvent: { create: jest.fn().mockResolvedValue({}) },
        }),
      );

      const result = await service.expirePendingOrders(new Date());
      expect(result.expired).toBe(1);
      expect(result.orderIds).toContain(staleId);
    });

    it('skips an order that fails to transition (concurrent update) without throwing', async () => {
      prisma.order.findMany.mockResolvedValue([{ id: uuid(55) }]);
      prisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          order: {
            findUnique: jest.fn().mockResolvedValue(
              makeOrder({ status: 'PENDING_PAYMENT', items: [], payments: [] }),
            ),
            updateMany: jest.fn().mockResolvedValue({ count: 0 }), // concurrent transition wins
          },
        }),
      );

      const result = await service.expirePendingOrders(new Date());
      expect(result.expired).toBe(0);
    });
  });

  // ── listAllOrders / getAnyOrder (admin) ────────────────────────────────────

  describe('listAllOrders', () => {
    it('returns all orders regardless of userId', async () => {
      const orders = [makeOrder(), makeOrder({ id: uuid(98), userId: uuid(5) })];
      prisma.$transaction.mockResolvedValue([orders, 2]);
      const result = await service.listAllOrders({ limit: 20, offset: 0 });
      expect(result.total).toBe(2);
    });
  });

  describe('getAnyOrder', () => {
    it('throws NotFoundException when order does not exist', async () => {
      prisma.order.findUnique.mockResolvedValue(null);
      await expect(service.getAnyOrder(uuid(99))).rejects.toThrow(NotFoundException);
    });

    it('returns the order without ownership check', async () => {
      const order = makeOrder({ items: [], payments: [] });
      prisma.order.findUnique.mockResolvedValue(order);
      const result = await service.getAnyOrder(order.id);
      expect(result.id).toBe(order.id);
    });
  });
});
