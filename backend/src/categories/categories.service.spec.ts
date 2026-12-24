import { ConflictException } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { CategoriesService } from './categories.service';

describe('CategoriesService', () => {
  let service: CategoriesService;
  let prisma: {
    category: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };
  let cache: jest.Mocked<Pick<CacheService, 'get' | 'set' | 'delByPrefix'>>;

  beforeEach(() => {
    prisma = {
      category: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      delByPrefix: jest.fn().mockResolvedValue(undefined),
    };
    service = new CategoriesService(
      prisma as unknown as PrismaService,
      cache as unknown as CacheService,
    );
  });

  it('creates a category with auto-generated slug and invalidates caches', async () => {
    prisma.category.findFirst.mockResolvedValueOnce(null);
    prisma.category.create.mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Fresh Bakery',
      slug: 'fresh-bakery',
    });

    const created = await service.create({ name: 'Fresh Bakery' });

    expect(created.slug).toBe('fresh-bakery');
    expect(cache.delByPrefix).toHaveBeenCalledWith('ecocart:categories:');
  });

  it('prevents deleting a category that still contains products', async () => {
    prisma.category.findUnique.mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Fruits',
      _count: { products: 4 },
    });

    await expect(
      service.remove('11111111-1111-4111-8111-111111111111'),
    ).rejects.toThrow(ConflictException);
  });
});
