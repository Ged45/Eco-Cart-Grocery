import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { slugify } from '../common/utils/slug.util';
import { PrismaService } from '../prisma/prisma.service';
import { CategoryResponseDto } from './dto/category-response.dto';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

const CATEGORIES_CACHE_PREFIX = 'ecocart:categories:';
const PRODUCTS_CACHE_PREFIX = 'ecocart:products:';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async findAll(): Promise<CategoryResponseDto[]> {
    const cacheKey = `${CATEGORIES_CACHE_PREFIX}list`;
    const cached = await this.cache.get<CategoryResponseDto[]>(cacheKey);
    if (cached) return cached;

    const categories = await this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { products: { where: { isActive: true } } },
        },
      },
    });

    const mapped: CategoryResponseDto[] = categories.map(({ _count, ...cat }) => ({
      ...cat,
      productCount: _count.products,
    }));

    await this.cache.set(cacheKey, mapped);
    return mapped;
  }

  async findOne(id: string): Promise<CategoryResponseDto> {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: {
        _count: { select: { products: true } },
      },
    });

    if (!category) {
      throw new NotFoundException(`Category "${id}" not found`);
    }

    const { _count, ...rest } = category;
    return { ...rest, productCount: _count.products };
  }

  async create(dto: CreateCategoryDto): Promise<CategoryResponseDto> {
    const resolvedSlug = dto.slug ? slugify(dto.slug) : slugify(dto.name);

    const existing = await this.prisma.category.findFirst({
      where: { slug: resolvedSlug },
    });
    if (existing) {
      throw new ConflictException(
        `Category with slug "${resolvedSlug}" already exists`,
      );
    }

    const created = await this.prisma.category.create({
      data: {
        name: dto.name.trim(),
        slug: resolvedSlug,
      },
    });

    await this.invalidateCaches();
    return { ...created, productCount: 0 };
  }

  async update(
    id: string,
    dto: UpdateCategoryDto,
  ): Promise<CategoryResponseDto> {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Category "${id}" not found`);
    }

    const nextSlug = dto.slug
      ? slugify(dto.slug)
      : dto.name
        ? slugify(dto.name)
        : undefined;

    if (nextSlug) {
      const conflict = await this.prisma.category.findFirst({
        where: {
          id: { not: id },
          slug: nextSlug,
        },
      });
      if (conflict) {
        throw new ConflictException(
          `Another category with slug "${nextSlug}" already exists`,
        );
      }
    }

    const updated = await this.prisma.category.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
      },
      include: { _count: { select: { products: true } } },
    });

    await this.invalidateCaches();
    const { _count, ...rest } = updated;
    return { ...rest, productCount: _count.products };
  }

  async remove(id: string): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.category.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });

    if (!existing) {
      throw new NotFoundException(`Category "${id}" not found`);
    }

    if (existing._count.products > 0) {
      throw new ConflictException(
        `Cannot delete category "${existing.name}" because it has ${existing._count.products} product(s)`,
      );
    }

    await this.prisma.category.delete({ where: { id } });
    await this.invalidateCaches();
    return { deleted: true, id };
  }

  private async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.cache.delByPrefix(CATEGORIES_CACHE_PREFIX),
      this.cache.delByPrefix(PRODUCTS_CACHE_PREFIX),
    ]);
  }
}
