import {
<<<<<<< HEAD
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { UpdateCategoryStatusDto } from './dto/update-category-status.dto';

@Injectable()
export class CategoriesService {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Generate a unique slug from category name
   */
  private async generateSlug(name: string, excludeId?: string): Promise<string> {
    // Convert to lowercase and replace spaces with hyphens
    let baseSlug = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '') // Remove special characters
      .replace(/\s+/g, '-') // Replace spaces with hyphens
      .replace(/-+/g, '-'); // Replace multiple hyphens with single

    // Remove leading/trailing hyphens
    baseSlug = baseSlug.replace(/^-+|-+$/g, '');

    let slug = baseSlug;
    let counter = 1;

    // Ensure slug is unique
    while (true) {
      const existing = await this.prisma.category.findUnique({
        where: { slug },
        select: { id: true },
      });

      // If no existing category or it's the same category being updated
      if (!existing || (excludeId && existing.id === excludeId)) {
        break;
      }

      // Append counter and try again
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    return slug;
  }

  /**
   * Check if setting parentId would create a circular reference
   */
  private async hasCircularReference(
    categoryId: string,
    parentId: string,
  ): Promise<boolean> {
    // Cannot be parent of itself
    if (categoryId === parentId) {
      return true;
    }

    // Check if parentId is a descendant of categoryId
    let currentParentId: string | null = parentId;

    while (currentParentId) {
      if (currentParentId === categoryId) {
        return true; // Circular reference detected
      }

      const parent = await this.prisma.category.findUnique({
        where: { id: currentParentId },
        select: { parentId: true },
      });

      if (!parent) {
        break;
      }

      currentParentId = parent.parentId;
    }

    return false;
  }

  /**
   * Create a new category (Admin only)
   */
  async create(createCategoryDto: CreateCategoryDto) {
    const { name, description, parentId, imageUrl, isActive } = createCategoryDto;

    // Check if name already exists
    const existingByName = await this.prisma.category.findUnique({
      where: { name: name.trim() },
    });

    if (existingByName) {
      throw new ConflictException('Category name already exists');
    }

    // Validate parent exists if provided
    if (parentId) {
      const parent = await this.prisma.category.findUnique({
        where: { id: parentId },
      });

      if (!parent) {
        throw new BadRequestException('Parent category not found');
      }
    }

    // Generate unique slug
    const slug = await this.generateSlug(name);

    // Create category
    const category = await this.prisma.category.create({
      data: {
        name: name.trim(),
        slug,
        description: description?.trim() || null,
        parentId: parentId || null,
        imageUrl: imageUrl || null,
        isActive: isActive !== undefined ? isActive : true,
      },
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
=======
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
>>>>>>> origin/main
        },
      },
    });

<<<<<<< HEAD
    this.logger.log(`Category created: ${category.name} (${category.id})`);

    return category;
  }

  /**
   * Get all active categories (Customer)
   */
  async findAllActive(page: number = 1, limit: number = 10, parentId?: string) {
    const skip = (page - 1) * limit;
    const maxLimit = Math.min(limit, 50); // Cap at 50

    const where: any = { isActive: true };

    if (parentId) {
      where.parentId = parentId;
    }

    const [categories, total] = await Promise.all([
      this.prisma.category.findMany({
        where,
        skip,
        take: maxLimit,
        orderBy: { name: 'asc' },
        include: {
          parent: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
          _count: {
            select: { children: true },
          },
        },
      }),
      this.prisma.category.count({ where }),
    ]);

    return {
      categories,
      pagination: {
        total,
        page,
        limit: maxLimit,
        totalPages: Math.ceil(total / maxLimit),
      },
    };
  }

  /**
   * Get all categories including inactive (Admin)
   */
  async findAll(page: number = 1, limit: number = 10, isActive?: boolean, parentId?: string) {
    const skip = (page - 1) * limit;
    const maxLimit = Math.min(limit, 50);

    const where: any = {};

    if (isActive !== undefined) {
      where.isActive = isActive;
    }

    if (parentId) {
      where.parentId = parentId;
    }

    const [categories, total] = await Promise.all([
      this.prisma.category.findMany({
        where,
        skip,
        take: maxLimit,
        orderBy: { createdAt: 'desc' },
        include: {
          parent: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
          _count: {
            select: { children: true },
          },
        },
      }),
      this.prisma.category.count({ where }),
    ]);

    return {
      categories,
      pagination: {
        total,
        page,
        limit: maxLimit,
        totalPages: Math.ceil(total / maxLimit),
      },
    };
  }

  /**
   * Get category by ID (Customer - active only)
   */
  async findOneActive(id: string) {
    const category = await this.prisma.category.findFirst({
      where: {
        id,
        isActive: true,
      },
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        children: {
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            slug: true,
            imageUrl: true,
          },
        },
      },
    });

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    return category;
  }

  /**
   * Get category by ID (Admin - any status)
   */
  async findOne(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        children: {
          select: {
            id: true,
            name: true,
            slug: true,
            isActive: true,
          },
        },
=======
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
>>>>>>> origin/main
      },
    });

    if (!category) {
<<<<<<< HEAD
      throw new NotFoundException('Category not found');
    }

    return category;
  }

  /**
   * Get category by slug (Customer - active only)
   */
  async findBySlugActive(slug: string) {
    const category = await this.prisma.category.findFirst({
      where: {
        slug,
        isActive: true,
      },
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        children: {
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            slug: true,
            imageUrl: true,
          },
        },
      },
    });

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    return category;
  }

  /**
   * Update category (Admin only)
   */
  async update(id: string, updateCategoryDto: UpdateCategoryDto) {
    // Verify category exists
    const existing = await this.prisma.category.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Category not found');
    }

    const { name, description, parentId, imageUrl, isActive } = updateCategoryDto;

    // If name is being changed, check uniqueness and regenerate slug
    let slug = existing.slug;
    if (name && name.trim() !== existing.name) {
      const existingByName = await this.prisma.category.findUnique({
        where: { name: name.trim() },
      });

      if (existingByName && existingByName.id !== id) {
        throw new ConflictException('Category name already exists');
      }

      slug = await this.generateSlug(name, id);
    }

    // If parentId is being changed, validate it
    if (parentId !== undefined) {
      if (parentId === null) {
        // Removing parent is allowed
      } else {
        // Validate parent exists
        const parent = await this.prisma.category.findUnique({
          where: { id: parentId },
        });

        if (!parent) {
          throw new BadRequestException('Parent category not found');
        }

        // Check for circular reference
        const hasCircular = await this.hasCircularReference(id, parentId);
        if (hasCircular) {
          throw new BadRequestException(
            'Circular category relationship detected. A category cannot be a parent of its ancestor.',
          );
        }
      }
    }

    // Build update data
    const updateData: any = {};
    if (name !== undefined) {
      updateData.name = name.trim();
      updateData.slug = slug;
    }
    if (description !== undefined) {
      updateData.description = description?.trim() || null;
    }
    if (parentId !== undefined) {
      updateData.parentId = parentId;
    }
    if (imageUrl !== undefined) {
      updateData.imageUrl = imageUrl;
    }
    if (isActive !== undefined) {
      updateData.isActive = isActive;
    }

    // Update category
    const category = await this.prisma.category.update({
      where: { id },
      data: updateData,
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });

    this.logger.log(`Category updated: ${category.name} (${category.id})`);

    return category;
  }

  /**
   * Update category status (Admin only)
   */
  async updateStatus(id: string, updateStatusDto: UpdateCategoryStatusDto) {
    const existing = await this.prisma.category.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Category not found');
    }

    const category = await this.prisma.category.update({
      where: { id },
      data: { isActive: updateStatusDto.isActive },
      select: {
        id: true,
        name: true,
        slug: true,
        isActive: true,
      },
    });

    this.logger.log(
      `Category status updated: ${category.name} (${category.id}) - isActive: ${category.isActive}`,
    );

    return category;
  }

  /**
   * Delete category (Admin only - safe delete)
   */
  async remove(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: {
        children: {
          where: { isActive: true },
          select: { id: true },
        },
      },
    });

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    // Check if category has active children
    if (category.children.length > 0) {
      throw new BadRequestException(
        `Cannot delete category with ${category.children.length} active subcategories. Please reassign or delete them first.`,
      );
    }

    // For now, perform soft delete by deactivating
    // In Phase 10, we'll check for products as well
    await this.prisma.category.update({
      where: { id },
      data: { isActive: false },
    });

    this.logger.log(`Category soft deleted (deactivated): ${category.name} (${id})`);

    return {
      message: 'Category deactivated successfully',
    };
=======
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
>>>>>>> origin/main
  }
}
