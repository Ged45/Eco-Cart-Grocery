import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class ReserveStockDto {
  @ApiProperty({ example: 2, minimum: 1 })
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional({ example: 'order-9f2c1a', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceId?: string;
}
