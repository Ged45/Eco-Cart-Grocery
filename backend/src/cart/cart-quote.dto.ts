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
  currency: 'USD';
  lines: CartQuoteLineDto[];
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
}
