import {
<<<<<<< HEAD
  Controller,
  Get,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  Version,
  ParseIntPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import { CategoriesService } from './categories.service';

=======
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AdminRoleGuard } from '../common/guards/admin-role.guard';
import { CategoriesService } from './categories.service';
import { CategoryResponseDto } from './dto/category-response.dto';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiTags('Categories')
>>>>>>> origin/main
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
<<<<<<< HEAD
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async findAll(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Query('parentId') parentId?: string,
  ) {
    const result = await this.categoriesService.findAllActive(page, limit, parentId);

    return {
      message: 'Categories retrieved successfully',
      data: result,
    };
  }

  @Get('slug/:slug')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async findBySlug(@Param('slug') slug: string) {
    const category = await this.categoriesService.findBySlugActive(slug);

    return {
      message: 'Category retrieved successfully',
      data: category,
    };
  }

  @Get(':id')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async findOne(@Param('id') id: string) {
    const category = await this.categoriesService.findOneActive(id);

    return {
      message: 'Category retrieved successfully',
      data: category,
    };
=======
  @ApiOperation({ summary: 'List all grocery categories with active product counts' })
  @ApiResponse({ status: 200, type: [CategoryResponseDto] })
  findAll(): Promise<CategoryResponseDto[]> {
    return this.categoriesService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a category by UUID' })
  @ApiResponse({ status: 200, type: CategoryResponseDto })
  @ApiResponse({ status: 404, description: 'Category not found' })
  findOne(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<CategoryResponseDto> {
    return this.categoriesService.findOne(id);
  }

  @Post()
  @UseGuards(AdminRoleGuard)
  @ApiHeader({
    name: 'X-User-Role',
    description: 'Caller role forwarded by Auth/Gateway (must be ADMIN)',
    required: false,
  })
  @ApiOperation({ summary: 'Create a category (Admin)' })
  @ApiResponse({ status: 201, type: CategoryResponseDto })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  @ApiResponse({ status: 409, description: 'Duplicate category slug' })
  create(@Body() dto: CreateCategoryDto): Promise<CategoryResponseDto> {
    return this.categoriesService.create(dto);
  }

  @Patch(':id')
  @UseGuards(AdminRoleGuard)
  @ApiHeader({
    name: 'X-User-Role',
    description: 'Caller role forwarded by Auth/Gateway (must be ADMIN)',
    required: false,
  })
  @ApiOperation({ summary: 'Update a category (Admin)' })
  @ApiResponse({ status: 200, type: CategoryResponseDto })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  @ApiResponse({ status: 404, description: 'Category not found' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<CategoryResponseDto> {
    return this.categoriesService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(AdminRoleGuard)
  @ApiHeader({
    name: 'X-User-Role',
    description: 'Caller role forwarded by Auth/Gateway (must be ADMIN)',
    required: false,
  })
  @ApiOperation({ summary: 'Delete an empty category (Admin)' })
  @ApiResponse({ status: 200, description: 'Category deleted' })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  @ApiResponse({ status: 409, description: 'Category still has products' })
  remove(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.categoriesService.remove(id);
>>>>>>> origin/main
  }
}
