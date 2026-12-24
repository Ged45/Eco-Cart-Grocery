export interface CartItemDto {
  id: string;
  productId: string;
  name: string;
  slug: string;
  unit: string;
  imageUrl: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  available: boolean;
}

export interface CartResponseDto {
  id: string;
  items: CartItemDto[];
  totalItems: number;
  subtotalCents: number;
  updatedAt: Date;
}
