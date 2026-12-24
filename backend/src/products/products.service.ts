import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OutboxStatus, Prisma } from '@prisma/client';
import { CacheService } from '../cache/cache.service';
import { slugify } from '../common/utils/slug.util';
import type { CatalogueRoutingKey } from '../messaging/events.types';
import { MessagingService } from '../messaging/messaging.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { CreateProductDto } from './dto/create-product.dto';
import {
  PaginatedProductsResponseDto,
  ProductResponseDto,
} from './dto/product-response.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { ReserveStockDto } from './dto/reserve-stock.dto';
import { UpdateProductDto } from './dto/update-product.dto';

const PRODUCTS_CACHE_PREFIX = 'ecocart:products:';
const CATEGORIES_CACHE_PREFIX = 'ecocart:categories:';
const LOW_STOCK_THRESHOLD = Number(process.env.LOW_STOCK_THRESHOLD ?? 5);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ProductWithCategory = Prisma.ProductGetPayload<{
  include: { category: { select: { id: true; slug: true; name: true } } };
}>;

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly messaging: MessagingService,
  ) {}

  async findAll(
    query: QueryProductsDto,
  ): Promise<PaginatedProductsResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortBy = query.sortBy ?? 'name';
    const sortOrder = query.sortOrder ?? 'asc';

    if (
      query.minPriceCents !== undefined &&
      query.maxPriceCents !== undefined &&
      query.minPriceCents > query.maxPriceCents
    ) {
      throw new BadRequestException(
        'minPriceCents cannot be greater than maxPriceCents',
      );
    }

    const cacheKey = `${PRODUCTS_CACHE_PREFIX}list:${JSON.stringify({
      q: query.q?.trim() ?? null,
      categoryId: query.categoryId ?? null,
      category: query.category?.trim().toLowerCase() ?? null,
      organic: query.organic ?? null,
      inStock: query.inStock ?? null,
      minPriceCents: query.minPriceCents ?? null,
      maxPriceCents: query.maxPriceCents ?? null,
      includeInactive: query.includeInactive ?? false,
      sortBy,
      sortOrder,
      page,
      limit,
    })}`;

    const cached =
      await this.cache.get<PaginatedProductsResponseDto>(cacheKey);
    if (cached) return cached;

    const where: Prisma.ProductWhereInput = {};

    if (!query.includeInactive) {
      where.isActive = true;
    }

    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }

    if (query.category && query.category.trim().toLowerCase() !== 'all') {
      const catTerm = query.category.trim();
      where.category = {
        OR: [
          { slug: { equals: catTerm.toLowerCase() } },
          { name: { equals: catTerm, mode: 'insensitive' } },
        ],
      };
    }

    if (query.organic !== undefined) {
      where.organic = query.organic;
    }

    if (query.inStock === true) {
      where.stock = { gt: 0 };
    } else if (query.inStock === false) {
      where.stock = { lte: 0 };
    }

    if (
      query.minPriceCents !== undefined ||
      query.maxPriceCents !== undefined
    ) {
      where.priceCents = {
        ...(query.minPriceCents !== undefined
          ? { gte: query.minPriceCents }
          : {}),
        ...(query.maxPriceCents !== undefined
          ? { lte: query.maxPriceCents }
          : {}),
      };
    }

    if (query.q && query.q.trim().length > 0) {
      const term = query.q.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { slug: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include: {
          category: { select: { id: true, slug: true, name: true } },
        },
        orderBy: { [sortBy]: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const result: PaginatedProductsResponseDto = {
      items: rows.map((row) => this.toResponse(row)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };

    await this.cache.set(cacheKey, result);
    return result;
  }

  async findOne(idOrSlug: string): Promise<ProductResponseDto> {
    const cacheKey = `${PRODUCTS_CACHE_PREFIX}detail:${idOrSlug}`;
    const cached = await this.cache.get<ProductResponseDto>(cacheKey);
    if (cached) return cached;

    const where: Prisma.ProductWhereInput = UUID_REGEX.test(idOrSlug)
      ? { id: idOrSlug }
      : { OR: [{ slug: idOrSlug }, { legacyId: idOrSlug }] };

    const product = await this.prisma.product.findFirst({
      where,
      include: {
        category: { select: { id: true, slug: true, name: true } },
      },
    });

    if (!product) {
      throw new NotFoundException(`Product "${idOrSlug}" not found`);
    }

    const mapped = this.toResponse(product);
    await this.cache.set(cacheKey, mapped);
    return mapped;
  }

  async create(dto: CreateProductDto): Promise<ProductResponseDto> {
    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
    });
    if (!category) {
      throw new BadRequestException(
        `Category "${dto.categoryId}" does not exist`,
      );
    }

    const resolvedSlug = dto.slug ? slugify(dto.slug) : slugify(dto.name);

    const conflict = await this.prisma.product.findFirst({
      where: {
        OR: [
          { slug: resolvedSlug },
          ...(dto.legacyId ? [{ legacyId: dto.legacyId }] : []),
        ],
      },
    });
    if (conflict) {
      throw new ConflictException(
        `Product with slug "${resolvedSlug}" or legacyId "${dto.legacyId ?? ''}" already exists`,
      );
    }

    const created = await this.prisma.product.create({
      data: {
        name: dto.name.trim(),
        slug: resolvedSlug,
        legacyId: dto.legacyId?.trim() || null,
        description: dto.description?.trim() || null,
        categoryId: dto.categoryId,
        unit: dto.unit.trim(),
        imageUrl: dto.imageUrl?.trim() || null,
        organic: dto.organic ?? false,
        priceCents: dto.priceCents,
        stock: dto.stock,
        isActive: dto.isActive ?? true,
      },
      include: {
        category: { select: { id: true, slug: true, name: true } },
      },
    });

    const mapped = this.toResponse(created);
    await this.invalidateCaches();
    await this.emitEvent('product.created', this.toEventPayload(mapped));
    if (mapped.isActive && mapped.isLowStock) {
      await this.emitEvent('product.stock.low', {
        productId: mapped.id,
        slug: mapped.slug,
        name: mapped.name,
        stock: mapped.stock,
        threshold: LOW_STOCK_THRESHOLD,
      });
    }
    return mapped;
  }

  async update(
    id: string,
    dto: UpdateProductDto,
  ): Promise<ProductResponseDto> {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Product "${id}" not found`);
    }

    if (dto.categoryId) {
      const category = await this.prisma.category.findUnique({
        where: { id: dto.categoryId },
      });
      if (!category) {
        throw new BadRequestException(
          `Category "${dto.categoryId}" does not exist`,
        );
      }
    }

    const nextSlug = dto.slug
      ? slugify(dto.slug)
      : dto.name
        ? slugify(dto.name)
        : undefined;

    if (nextSlug || dto.legacyId) {
      const conflict = await this.prisma.product.findFirst({
        where: {
          id: { not: id },
          OR: [
            ...(nextSlug ? [{ slug: nextSlug }] : []),
            ...(dto.legacyId ? [{ legacyId: dto.legacyId.trim() }] : []),
          ],
        },
      });
      if (conflict) {
        throw new ConflictException(
          'Another product with that slug or legacyId already exists',
        );
      }
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
        ...(dto.legacyId !== undefined
          ? { legacyId: dto.legacyId?.trim() || null }
          : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit.trim() } : {}),
        ...(dto.imageUrl !== undefined
          ? { imageUrl: dto.imageUrl?.trim() || null }
          : {}),
        ...(dto.organic !== undefined ? { organic: dto.organic } : {}),
        ...(dto.priceCents !== undefined ? { priceCents: dto.priceCents } : {}),
        ...(dto.stock !== undefined ? { stock: dto.stock } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: {
        category: { select: { id: true, slug: true, name: true } },
      },
    });

    const mapped = this.toResponse(updated);
    await this.invalidateCaches();
    await this.emitEvent('product.updated', this.toEventPayload(mapped));
    if (mapped.isActive && mapped.isLowStock) {
      await this.emitEvent('product.stock.low', {
        productId: mapped.id,
        slug: mapped.slug,
        name: mapped.name,
        stock: mapped.stock,
        threshold: LOW_STOCK_THRESHOLD,
      });
    }
    return mapped;
  }

  async remove(id: string): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, slug: true, name: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException(`Product "${id}" not found`);
    }

    await this.prisma.product.delete({ where: { id } });
    await this.invalidateCaches();
    await this.emitEvent(
      'product.deleted',
      this.toEventPayload(this.toResponse(existing)),
    );
    return { deleted: true, id };
  }

  async adjustStock(
    id: string,
    dto: AdjustStockDto,
  ): Promise<ProductResponseDto> {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Product "${id}" not found`);
    }

    const nextStock = existing.stock + dto.delta;
    if (nextStock < 0) {
      throw new BadRequestException(
        `Insufficient stock: current ${existing.stock}, requested delta ${dto.delta}`,
      );
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: { stock: nextStock },
      include: {
        category: { select: { id: true, slug: true, name: true } },
      },
    });

    const mapped = this.toResponse(updated);
    await this.invalidateCaches();
    await this.emitEvent('product.stock.updated', {
      productId: mapped.id,
      slug: mapped.slug,
      previousStock: existing.stock,
      newStock: mapped.stock,
      delta: dto.delta,
      reason: dto.reason ?? 'manual_adjustment',
    });
    if (mapped.isActive && mapped.isLowStock) {
      await this.emitEvent('product.stock.low', {
        productId: mapped.id,
        slug: mapped.slug,
        name: mapped.name,
        stock: mapped.stock,
        threshold: LOW_STOCK_THRESHOLD,
      });
    }
    return mapped;
  }

  async reserveStock(
    id: string,
    dto: ReserveStockDto,
  ): Promise<ProductResponseDto> {
    const result = await this.prisma.$transaction(async (tx) => {
      const current = await tx.product.findUnique({ where: { id } });
      if (!current || !current.isActive) {
        throw new NotFoundException(`Active product "${id}" not found`);
      }

      const updatedCount = await tx.product.updateMany({
        where: {
          id,
          isActive: true,
          stock: { gte: dto.quantity },
        },
        data: {
          stock: { decrement: dto.quantity },
        },
      });

      if (updatedCount.count === 0) {
        throw new ConflictException(
          `Insufficient stock for product "${current.name}". Available: ${current.stock}, requested: ${dto.quantity}`,
        );
      }

      const updated = await tx.product.findUniqueOrThrow({
        where: { id },
        include: {
          category: { select: { id: true, slug: true, name: true } },
        },
      });

      return { previousStock: current.stock, updated };
    });

    const mapped = this.toResponse(result.updated);
    await this.invalidateCaches();
    await this.emitEvent('product.stock.updated', {
      productId: mapped.id,
      slug: mapped.slug,
      previousStock: result.previousStock,
      newStock: mapped.stock,
      delta: -dto.quantity,
      reason: dto.referenceId
        ? `reservation:${dto.referenceId}`
        : 'stock_reserved',
    });
    if (mapped.isActive && mapped.isLowStock) {
      await this.emitEvent('product.stock.low', {
        productId: mapped.id,
        slug: mapped.slug,
        name: mapped.name,
        stock: mapped.stock,
        threshold: LOW_STOCK_THRESHOLD,
      });
    }
    return mapped;
  }

  async releaseStock(
    id: string,
    dto: ReserveStockDto,
  ): Promise<ProductResponseDto> {
    return this.adjustStock(id, {
      delta: dto.quantity,
      reason: dto.referenceId
        ? `release:${dto.referenceId}`
        : 'stock_released',
    });
  }

  private toResponse(product: ProductWithCategory): ProductResponseDto {
    return {
      id: product.id,
      slug: product.slug,
      legacyId: product.legacyId,
      name: product.name,
      description: product.description,
      categoryId: product.categoryId,
      category: product.category,
      unit: product.unit,
      imageUrl: product.imageUrl,
      organic: product.organic,
      priceCents: product.priceCents,
      price: Number((product.priceCents / 100).toFixed(2)),
      stock: product.stock,
      outOfStock: product.stock <= 0,
      isLowStock: product.stock <= LOW_STOCK_THRESHOLD,
      isActive: product.isActive,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  private toEventPayload(product: ProductResponseDto) {
    return {
      productId: product.id,
      slug: product.slug,
      name: product.name,
      priceCents: product.priceCents,
      unit: product.unit,
      stock: product.stock,
      organic: product.organic,
      categoryId: product.categoryId,
      isActive: product.isActive,
    };
  }

  private async emitEvent<T>(
    eventType: CatalogueRoutingKey,
    data: T,
  ): Promise<void> {
    const { published, envelope } = await this.messaging.publishEvent(
      eventType,
      data,
    );

    if (this.prisma.outboxEvent?.create) {
      await this.prisma.outboxEvent
        .create({
          data: {
            id: envelope.eventId,
            type: envelope.eventType,
            version: envelope.version,
            payload: envelope as unknown as Prisma.InputJsonValue,
            status: published ? OutboxStatus.PUBLISHED : OutboxStatus.PENDING,
            publishedAt: published ? new Date() : null,
          },
        })
        .catch(() => undefined);
    }
  }

  private async invalidateCaches(): Promise<void> {
    await Promise.all([
      this.cache.delByPrefix(PRODUCTS_CACHE_PREFIX),
      this.cache.delByPrefix(CATEGORIES_CACHE_PREFIX),
    ]);
  }
}
