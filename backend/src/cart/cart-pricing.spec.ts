import { calculateCartTotals, createCartQuote } from './cart-pricing';

describe('cart pricing', () => {
  it('rounds 8% tax to the nearest cent', () => {
    expect(calculateCartTotals(6).taxCents).toBe(0);
    expect(calculateCartTotals(7).taxCents).toBe(1);
    expect(calculateCartTotals(19).taxCents).toBe(2);
  });

  it('charges shipping at exactly 5000 cents and waives it above that', () => {
    expect(calculateCartTotals(5000)).toMatchObject({
      shippingCents: 599,
      taxCents: 400,
      totalCents: 5999,
    });
    expect(calculateCartTotals(5001)).toMatchObject({
      shippingCents: 0,
      taxCents: 400,
      totalCents: 5401,
    });
  });

  it('returns zero amounts for an empty cart', () => {
    expect(createCartQuote([])).toEqual({
      currency: 'USD',
      lines: [],
      subtotalCents: 0,
      shippingCents: 0,
      taxCents: 0,
      totalCents: 0,
    });
  });
});
