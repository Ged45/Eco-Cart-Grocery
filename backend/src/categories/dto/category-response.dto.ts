import { ApiProperty } from '@nestjs/swagger';

export class CategoryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'fruits' })
  slug: string;

  @ApiProperty({ example: 'Fruits' })
  name: string;

  @ApiProperty({ example: 4 })
  productCount: number;
}
