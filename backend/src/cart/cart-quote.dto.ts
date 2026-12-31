export interface CartQuoteLineDto {
  itemId: string;
  productId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  available: boolean;
}

export interface CartQuoteDto {
  currency: string;
  lines: CartQuoteLineDto[];
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
}
