import { CartQuoteDto, CartQuoteLineDto } from './cart-quote.dto';

export const TAX_RATE_PERCENT = 8;
export const SHIPPING_CENTS = 599;
export const FREE_SHIPPING_THRESHOLD_CENTS = 5000;

export function calculateCartTotals(subtotalCents: number) {
  const taxCents = Math.floor((subtotalCents * TAX_RATE_PERCENT + 50) / 100);
  const shippingCents =
    subtotalCents > FREE_SHIPPING_THRESHOLD_CENTS
      ? 0
      : subtotalCents === 0
        ? 0
        : SHIPPING_CENTS;

  return {
    shippingCents,
    taxCents,
    totalCents: subtotalCents + shippingCents + taxCents,
  };
}

export function createCartQuote(lines: CartQuoteLineDto[]): CartQuoteDto {
  const quoteLines = lines.map((line) => ({
    ...line,
    lineTotalCents: line.unitPriceCents * line.quantity,
  }));
  const subtotalCents = quoteLines.reduce(
    (subtotal, line) => subtotal + line.lineTotalCents,
    0,
  );

  return {
    currency: 'USD',
    lines: quoteLines,
    subtotalCents,
    ...calculateCartTotals(subtotalCents),
  };
}
