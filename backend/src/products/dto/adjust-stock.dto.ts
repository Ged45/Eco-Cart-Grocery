import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength } from 'class-validator';

export class AdjustStockDto {
  @ApiProperty({ example: 10, description: 'Positive or negative delta' })
  @IsInt()
  delta: number;

  @ApiPropertyOptional({ example: 'restock_batch_12', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
