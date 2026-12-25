import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateProductDto {
  @ApiProperty({ example: 'Organic Hass Avocados', maxLength: 200 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ example: 'organic-hass-avocados', maxLength: 220 })
  @IsOptional()
  @IsString()
  @MaxLength(220)
  slug?: string;

  @ApiPropertyOptional({ example: '21', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  legacyId?: string;

  @ApiPropertyOptional({ example: 'Creamy organic Hass avocados picked fresh daily.' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId: string;

  @ApiProperty({ example: 'lb', maxLength: 50 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  unit: string;

  @ApiPropertyOptional({
    example: 'https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?w=400',
  })
  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  organic?: boolean;

  @ApiProperty({
    description: 'Unit price stored as integer cents (e.g. 299 = $2.99)',
    example: 299,
    minimum: 0,
  })
  @IsInt()
  @Min(0)
  priceCents: number;

  @ApiProperty({ example: 40, minimum: 0 })
  @IsInt()
  @Min(0)
  stock: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
