import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AdminRoleGuard } from '../common/guards/admin-role.guard';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { CreateProductDto } from './dto/create-product.dto';
import {
  PaginatedProductsResponseDto,
  ProductResponseDto,
} from './dto/product-response.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { ReserveStockDto } from './dto/reserve-stock.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductsService } from './products.service';

@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @ApiOperation({
    summary: 'Search, filter, sort, and paginate products in the catalogue',
  })
  @ApiResponse({ status: 200, type: PaginatedProductsResponseDto })
  findAll(
    @Query() query: QueryProductsDto,
  ): Promise<PaginatedProductsResponseDto> {
    return this.productsService.findAll(query);
  }

  @Get(':idOrSlug')
  @ApiOperation({
    summary: 'Get a single product by UUID, legacyId, or slug',
  })
  @ApiResponse({ status: 200, type: ProductResponseDto })
  @ApiResponse({ status: 404, description: 'Product not found' })
  findOne(@Param('idOrSlug') idOrSlug: string): Promise<ProductResponseDto> {
    return this.productsService.findOne(idOrSlug);
  }

  @Post()
  @UseGuards(AdminRoleGuard)
  @ApiHeader({
    name: 'X-User-Role',
    description: 'Caller role forwarded by Auth/Gateway (must be ADMIN)',
    required: false,
  })
  @ApiOperation({ summary: 'Create a product (Admin)' })
  @ApiResponse({ status: 201, type: ProductResponseDto })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  @ApiResponse({ status: 409, description: 'Duplicate slug or legacyId' })
  create(@Body() dto: CreateProductDto): Promise<ProductResponseDto> {
    return this.productsService.create(dto);
  }

  @Patch(':id')
  @UseGuards(AdminRoleGuard)
  @ApiHeader({
    name: 'X-User-Role',
    description: 'Caller role forwarded by Auth/Gateway (must be ADMIN)',
    required: false,
  })
  @ApiOperation({ summary: 'Update a product (Admin)' })
  @ApiResponse({ status: 200, type: ProductResponseDto })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProductDto,
  ): Promise<ProductResponseDto> {
    return this.productsService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(AdminRoleGuard)
  @ApiHeader({
    name: 'X-User-Role',
    description: 'Caller role forwarded by Auth/Gateway (must be ADMIN)',
    required: false,
  })
  @ApiOperation({ summary: 'Delete a product (Admin)' })
  @ApiResponse({ status: 200, description: 'Product deleted' })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  remove(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.productsService.remove(id);
  }

  @Patch(':id/stock')
  @UseGuards(AdminRoleGuard)
  @ApiHeader({
    name: 'X-User-Role',
    description: 'Caller role forwarded by Auth/Gateway (must be ADMIN)',
    required: false,
  })
  @ApiOperation({ summary: 'Adjust product stock quantity (Admin)' })
  @ApiResponse({ status: 200, type: ProductResponseDto })
  adjustStock(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdjustStockDto,
  ): Promise<ProductResponseDto> {
    return this.productsService.adjustStock(id, dto);
  }

  @Post(':id/stock/reserve')
  @ApiOperation({
    summary: 'Atomically reserve stock for cart/checkout or order creation',
  })
  @ApiResponse({ status: 201, type: ProductResponseDto })
  @ApiResponse({ status: 409, description: 'Insufficient stock' })
  reserveStock(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReserveStockDto,
  ): Promise<ProductResponseDto> {
    return this.productsService.reserveStock(id, dto);
  }

  @Post(':id/stock/release')
  @ApiOperation({
    summary: 'Release previously reserved stock (e.g. cancelled/expired order)',
  })
  @ApiResponse({ status: 201, type: ProductResponseDto })
  releaseStock(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReserveStockDto,
  ): Promise<ProductResponseDto> {
    return this.productsService.releaseStock(id, dto);
  }
}
