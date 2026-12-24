import { BadRequestException, ConflictException } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { MessagingService } from '../messaging/messaging.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsService } from './products.service';

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: {
    product: {
      count: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      delete: jest.Mock;
    };
    category: { findUnique: jest.Mock };
    outboxEvent: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let cache: jest.Mocked<Pick<CacheService, 'get' | 'set' | 'delByPrefix'>>;
  let messaging: jest.Mocked<Pick<MessagingService, 'publishEvent'>>;

  const sampleCategory = {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'fruits',
    name: 'Fruits',
  };

  const sampleDbProduct = {
    id: '22222222-2222-4222-8222-222222222222',
    slug: 'organic-bananas',
    legacyId: '1',
    name: 'Organic Bananas',
    description: 'Fresh organic bananas',
    categoryId: sampleCategory.id,
    category: sampleCategory,
    unit: 'lb',
    imageUrl: null,
    organic: true,
    priceCents: 99,
    stock: 10,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };

  beforeEach(() => {
    prisma = {
      product: {
        count: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        delete: jest.fn(),
      },
      category: { findUnique: jest.fn() },
      outboxEvent: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (cb) => cb(prisma)),
    };

    cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      delByPrefix: jest.fn().mockResolvedValue(undefined),
    };

    messaging = {
      publishEvent: jest.fn().mockImplementation(async (eventType, data) => ({
        published: true,
        envelope: {
          eventId: '33333333-3333-4333-8333-333333333333',
          eventType,
          occurredAt: new Date().toISOString(),
          producer: 'product-catalogue-module',
          version: 1,
          data,
        },
      })),
    };

    service = new ProductsService(
      prisma as unknown as PrismaService,
      cache as unknown as CacheService,
      messaging as unknown as MessagingService,
    );
  });

  it('returns cached products on Redis cache hit without querying Prisma', async () => {
    const cachedPayload = {
      items: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
    };
    cache.get.mockResolvedValueOnce(cachedPayload);

    const result = await service.findAll({ page: 1, limit: 20 });

    expect(result).toEqual(cachedPayload);
    expect(prisma.product.findMany).not.toHaveBeenCalled();
  });

  it('maps priceCents to price, outOfStock, and caches the result', async () => {
    prisma.product.count.mockResolvedValueOnce(1);
    prisma.product.findMany.mockResolvedValueOnce([sampleDbProduct]);

    const result = await service.findAll({ q: 'bananas' });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].priceCents).toBe(99);
    expect(result.items[0].price).toBe(0.99);
    expect(result.items[0].outOfStock).toBe(false);
    expect(cache.set).toHaveBeenCalledTimes(1);
  });

  it('rejects minPriceCents greater than maxPriceCents', async () => {
    await expect(
      service.findAll({ minPriceCents: 500, maxPriceCents: 100 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates product, invalidates caches, writes OutboxEvent, and emits product.created', async () => {
    prisma.category.findUnique.mockResolvedValueOnce(sampleCategory);
    prisma.product.findFirst.mockResolvedValueOnce(null);
    prisma.product.create.mockResolvedValueOnce({
      ...sampleDbProduct,
      stock: 3,
    });

    const created = await service.create({
      name: 'Organic Bananas',
      unit: 'lb',
      priceCents: 99,
      stock: 3,
      organic: true,
      categoryId: sampleCategory.id,
    });

    expect(created.isLowStock).toBe(true);
    expect(cache.delByPrefix).toHaveBeenCalledWith('ecocart:products:');
    expect(messaging.publishEvent).toHaveBeenCalledWith(
      'product.created',
      expect.objectContaining({ slug: 'organic-bananas' }),
    );
    expect(messaging.publishEvent).toHaveBeenCalledWith(
      'product.stock.low',
      expect.objectContaining({ stock: 3 }),
    );
    expect(prisma.outboxEvent.create).toHaveBeenCalled();
  });

  it('reserves stock atomically and throws ConflictException when insufficient', async () => {
    prisma.product.findUnique.mockResolvedValueOnce(sampleDbProduct);
    prisma.product.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.product.findUniqueOrThrow.mockResolvedValueOnce({
      ...sampleDbProduct,
      stock: 4,
    });

    const updated = await service.reserveStock(sampleDbProduct.id, {
      quantity: 6,
      referenceId: 'order-123',
    });

    expect(updated.stock).toBe(4);
    expect(messaging.publishEvent).toHaveBeenCalledWith(
      'product.stock.updated',
      expect.objectContaining({
        previousStock: 10,
        newStock: 4,
        delta: -6,
        reason: 'reservation:order-123',
      }),
    );

    prisma.product.findUnique.mockResolvedValueOnce(sampleDbProduct);
    prisma.product.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.reserveStock(sampleDbProduct.id, { quantity: 50 }),
    ).rejects.toThrow(ConflictException);
  });
});
