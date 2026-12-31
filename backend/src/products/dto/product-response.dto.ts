import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ProductCategorySummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'fruits' })
  slug: string;

  @ApiProperty({ example: 'Fruits' })
  name: string;
}

export class ProductResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'organic-bananas' })
  slug: string;

  @ApiPropertyOptional({ nullable: true, example: '1' })
  legacyId: string | null;

  @ApiProperty({ example: 'Organic Bananas' })
  name: string;

  @ApiPropertyOptional({ nullable: true })
  description: string | null;

  @ApiProperty({ format: 'uuid' })
  categoryId: string;

  @ApiProperty({ type: ProductCategorySummaryDto })
  category: ProductCategorySummaryDto;

  @ApiProperty({ example: 'lb' })
  unit: string;

  @ApiPropertyOptional({ nullable: true })
  imageUrl: string | null;

  @ApiProperty({ example: true })
  organic: boolean;

  @ApiProperty({ example: 99 })
  priceCents: number;

  @ApiProperty({ example: 0.99, description: 'Derived convenience value (priceCents / 100)' })
  price: number;

  @ApiProperty({ example: 50 })
  stock: number;

  @ApiProperty({ example: false })
  outOfStock: boolean;

  @ApiProperty({ example: false })
  isLowStock: boolean;

  @ApiProperty({ example: true })
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginationMetaDto {
  @ApiProperty({ example: 20 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}

export class PaginatedProductsResponseDto {
  @ApiProperty({ type: [ProductResponseDto] })
  items: ProductResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
