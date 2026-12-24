import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  Version,
  ParseIntPipe,
  DefaultValuePipe,
  ParseBoolPipe,
} from '@nestjs/common';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { UpdateCategoryStatusDto } from './dto/update-category-status.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('admin/categories')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminCategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Post()
  @Version('1')
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() createCategoryDto: CreateCategoryDto) {
    const category = await this.categoriesService.create(createCategoryDto);

    return {
      message: 'Category created successfully',
      data: category,
    };
  }

  @Get()
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async findAll(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Query('isActive', new DefaultValuePipe(null)) isActive?: string,
    @Query('parentId') parentId?: string,
  ) {
    // Convert isActive string to boolean if provided
    const isActiveBoolean =
      isActive === 'true' ? true : isActive === 'false' ? false : undefined;

    const result = await this.categoriesService.findAll(
      page,
      limit,
      isActiveBoolean,
      parentId,
    );

    return {
      message: 'Categories retrieved successfully',
      data: result,
    };
  }

  @Get(':id')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async findOne(@Param('id') id: string) {
    const category = await this.categoriesService.findOne(id);

    return {
      message: 'Category retrieved successfully',
      data: category,
    };
  }

  @Patch(':id')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async update(@Param('id') id: string, @Body() updateCategoryDto: UpdateCategoryDto) {
    const category = await this.categoriesService.update(id, updateCategoryDto);

    return {
      message: 'Category updated successfully',
      data: category,
    };
  }

  @Patch(':id/status')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async updateStatus(
    @Param('id') id: string,
    @Body() updateStatusDto: UpdateCategoryStatusDto,
  ) {
    const category = await this.categoriesService.updateStatus(id, updateStatusDto);

    return {
      message: 'Category status updated successfully',
      data: category,
    };
  }

  @Delete(':id')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async remove(@Param('id') id: string) {
    const result = await this.categoriesService.remove(id);

    return {
      message: result.message,
      data: null,
    };
  }
}
