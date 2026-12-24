import {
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

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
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
  }
}
