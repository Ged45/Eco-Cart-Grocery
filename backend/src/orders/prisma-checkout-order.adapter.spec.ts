import { OrderStatus, PaymentStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaCheckoutOrderAdapter } from './prisma-checkout-order.adapter';

function createHarness(options: { failOutbox?: boolean } = {}) {
  type TransactionMock = {
    paymentTransaction: {
      findUnique: () => Promise<ReturnType<typeof payment>>;
      updateMany: (args: { data: { status: PaymentStatus } }) => Promise<{
        count: number;
      }>;
    };
    order: {
      updateMany: (args: {
        data: { status: OrderStatus; stockReleasedAt?: Date };
        where: { reservationExpiresAt?: { lte?: Date } };
      }) => Promise<{ count: number }>;
    };
    product: {
      update: (args: {
        data: { stock: { increment: number } };
      }) => Promise<void>;
    };
    cart: { findUnique: () => Promise<{ id: string }> };
    cartItem: {
      updateMany: (args: {
        data: { quantity: { decrement: number } };
      }) => Promise<{ count: number }>;
      deleteMany: () => Promise<{ count: number }>;
    };
    outboxEvent: {
      create: (args: { data: unknown }) => Promise<unknown>;
    };
  };
  const state = {
    orderStatus: OrderStatus.PENDING_PAYMENT,
    paymentStatus: PaymentStatus.PENDING,
    stockReleasedAt: null as Date | null,
    reservationExpiresAt: new Date(Date.now() + 60_000),
    productStock: 10,
    cartQuantity: 3,
    events: [] as unknown[],
  };
  const order = {
    id: 'order-id',
    userId: 'user-id',
    status: state.orderStatus,
    currency: 'USD',
    subtotalCents: 5000,
    shippingCents: 599,
    taxCents: 400,
    totalCents: 5999,
    reservationExpiresAt: state.reservationExpiresAt,
    requestHash: 'request-hash',
    createdAt: new Date(Date.now() - 10_000),
    items: [{ productId: 'product-id', quantity: 2 }],
    payments: [],
  };
  const payment = () => ({
    id: 'payment-id',
    orderId: 'order-id',
    provider: 'mock',
    providerRef: 'EC123456789012345678',
    attemptKey: 'attempt-key',
    status: state.paymentStatus,
    amountCents: 5999,
    currency: 'USD',
    order: {
      ...order,
      status: state.orderStatus,
      reservationExpiresAt: state.reservationExpiresAt,
    },
  });
  const transaction = {
    paymentTransaction: {
      findUnique: jest.fn(() => Promise.resolve(payment())),
      updateMany: jest.fn(({ data }: { data: { status: PaymentStatus } }) => {
        if (state.paymentStatus !== PaymentStatus.PENDING) {
          return Promise.resolve({ count: 0 });
        }
        state.paymentStatus = data.status;
        return Promise.resolve({ count: 1 });
      }),
    },
    order: {
      updateMany: jest.fn(
        ({
          data,
          where,
        }: {
          data: { status: OrderStatus; stockReleasedAt?: Date };
          where: { reservationExpiresAt?: { lte?: Date } };
        }) => {
          if (
            state.orderStatus !== OrderStatus.PENDING_PAYMENT ||
            state.stockReleasedAt
          ) {
            return Promise.resolve({ count: 0 });
          }
          const expiryThreshold = where.reservationExpiresAt?.lte;
          if (expiryThreshold && state.reservationExpiresAt > expiryThreshold) {
            return Promise.resolve({ count: 0 });
          }
          state.orderStatus = data.status;
          state.stockReleasedAt = data.stockReleasedAt ?? null;
          return Promise.resolve({ count: 1 });
        },
      ),
    },
    product: {
      update: jest.fn(
        ({ data }: { data: { stock: { increment: number } } }) => {
          state.productStock += data.stock.increment;
          return Promise.resolve();
        },
      ),
    },
    cart: {
      findUnique: jest.fn(() => Promise.resolve({ id: 'cart-id' })),
    },
    cartItem: {
      updateMany: jest.fn(
        ({ data }: { data: { quantity: { decrement: number } } }) => {
          state.cartQuantity -= data.quantity.decrement;
          return Promise.resolve({ count: 1 });
        },
      ),
      deleteMany: jest.fn(() => {
        state.cartQuantity = 0;
        return Promise.resolve({ count: 1 });
      }),
    },
    outboxEvent: {
      create: jest.fn(({ data }: { data: unknown }) => {
        if (options.failOutbox) {
          return Promise.reject(new Error('outbox unavailable'));
        }
        state.events.push(data);
        return Promise.resolve(data);
      }),
    },
  };
  const transactionMock = transaction as TransactionMock;
  const prisma = {
    paymentTransaction: { findMany: jest.fn(() => Promise.resolve([])) },
    $transaction: jest.fn(
      (callback: (tx: TransactionMock) => Promise<unknown>) => {
        const before = {
          ...state,
          events: [...state.events],
        };
        return callback(transactionMock).catch((error: unknown) => {
          Object.assign(state, before);
          throw error;
        });
      },
    ),
  } as unknown as PrismaService;

  return {
    adapter: new PrismaCheckoutOrderAdapter(prisma),
    prisma,
    state,
    transaction,
  };
}

describe('PrismaCheckoutOrderAdapter payment lifecycle', () => {
  it('releases stock and writes one expiry event despite repeated expiry attempts', async () => {
    const harness = createHarness();
    harness.state.reservationExpiresAt = new Date(Date.now() - 1);

    await harness.adapter.expirePaymentAfterCancellation('payment-id');
    await harness.adapter.expirePaymentAfterCancellation('payment-id');

    expect(harness.state.orderStatus).toBe(OrderStatus.EXPIRED);
    expect(harness.state.paymentStatus).toBe(PaymentStatus.FAILED);
    expect(harness.state.productStock).toBe(12);
    expect(harness.state.events).toHaveLength(1);
    expect(harness.state.events[0]).toMatchObject({
      type: 'order.payment_expired',
    });
    expect(harness.transaction.product.update.mock.calls).toHaveLength(1);
    expect(harness.transaction.order.updateMany.mock.calls).toHaveLength(2);
  });

  it('confirms payment and removes only purchased cart quantity', async () => {
    const harness = createHarness();
    harness.state.reservationExpiresAt = new Date(Date.now() - 1);

    const result = await harness.adapter.applyPaymentResolution(
      'payment-id',
      'SUCCEEDED',
    );

    expect(result.order.status).toBe(OrderStatus.CONFIRMED);
    expect(result.payment.status).toBe(PaymentStatus.SUCCEEDED);
    expect(harness.state.productStock).toBe(10);
    expect(harness.state.cartQuantity).toBe(1);
    expect(harness.state.events).toMatchObject([
      { type: 'order.payment_succeeded' },
    ]);
  });

  it('rolls back payment, order, stock, cart and outbox changes on transaction failure', async () => {
    const harness = createHarness({ failOutbox: true });

    await expect(
      harness.adapter.applyPaymentResolution('payment-id', 'SUCCEEDED'),
    ).rejects.toThrow('outbox unavailable');

    expect(harness.state).toMatchObject({
      orderStatus: OrderStatus.PENDING_PAYMENT,
      paymentStatus: PaymentStatus.PENDING,
      productStock: 10,
      cartQuantity: 3,
      events: [],
    });
  });

  describe('PrismaCheckoutOrderAdapter checkout transaction', () => {
    type TransactionMock = {
      user: {
        findUnique: () => Promise<{ role: Role; isActive: boolean }>;
      };
      order: {
        findUnique: () => Promise<null>;
        findFirst: () => Promise<null>;
        create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
      };
      cart: {
        findUnique: () => Promise<{
          id: string;
          items: Array<{
            quantity: number;
            product: {
              id: string;
              name: string;
              unit: string;
              priceCents: number;
              stock: number;
              isActive: boolean;
            };
          }>;
        }>;
        update: () => Promise<unknown>;
      };
      product: { updateMany: () => Promise<{ count: number }> };
      paymentTransaction: {
        create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
      };
      outboxEvent: {
        create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
      };
    };

    function createCheckoutHarness(
      options: { activeProduct?: boolean; reservationCount?: number } = {},
    ) {
      const orderData: unknown[] = [];
      const paymentData: unknown[] = [];
      const outboxData: unknown[] = [];
      const createdOrder = {
        id: 'order-id',
        userId: 'user-id',
        status: OrderStatus.PENDING_PAYMENT,
        currency: 'USD',
        subtotalCents: 5000,
        shippingCents: 599,
        taxCents: 400,
        totalCents: 5999,
        reservationExpiresAt: new Date(Date.now() + 15 * 60_000),
        requestHash: 'request-hash',
        createdAt: new Date(),
        items: [
          {
            productId: 'product-id',
            productName: 'Apples',
            unit: 'kg',
            unitPriceCents: 2500,
            quantity: 2,
          },
        ],
        payments: [],
      };
      const transaction = {
        user: {
          findUnique: jest.fn(() =>
            Promise.resolve({ role: Role.CUSTOMER, isActive: true }),
          ),
        },
        order: {
          findUnique: jest.fn(() => Promise.resolve(null)),
          findFirst: jest.fn(() => Promise.resolve(null)),
          create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
            orderData.push(data);
            return Promise.resolve({
              ...createdOrder,
              ...data,
              id: 'order-id',
              items: createdOrder.items,
              payments: [],
            });
          }),
        },
        cart: {
          findUnique: jest.fn(() =>
            Promise.resolve({
              id: 'cart-id',
              items: [
                {
                  quantity: 2,
                  product: {
                    id: 'product-id',
                    name: 'Apples',
                    unit: 'kg',
                    priceCents: 2500,
                    stock: 5,
                    isActive: options.activeProduct ?? true,
                  },
                },
              ],
            }),
          ),
          update: jest.fn(() => Promise.resolve({})),
        },
        product: {
          updateMany: jest.fn(() =>
            Promise.resolve({
              count: options.reservationCount ?? 1,
            }),
          ),
        },
        paymentTransaction: {
          create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
            paymentData.push(data);
            return Promise.resolve({
              id: 'payment-id',
              ...data,
              status: PaymentStatus.PENDING,
            });
          }),
        },
        outboxEvent: {
          create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
            outboxData.push(data);
            return Promise.resolve(data);
          }),
        },
      };
      const transactionMock = transaction as TransactionMock;
      let isolationLevel: unknown;
      const prisma = {
        paymentTransaction: {
          findMany: jest.fn(() => Promise.resolve([])),
        },
        $transaction: jest.fn(
          (
            callback: (tx: TransactionMock) => Promise<unknown>,
            options?: { isolationLevel?: unknown },
          ) => {
            isolationLevel = options?.isolationLevel;
            return callback(transactionMock);
          },
        ),
      } as unknown as PrismaService;

      return {
        adapter: new PrismaCheckoutOrderAdapter(prisma),
        transaction,
        orderData,
        paymentData,
        outboxData,
        get isolationLevel() {
          return isolationLevel;
        },
      };
    }

    const input = {
      userId: 'user-id',
      idempotencyKey: 'checkout-key',
      requestHash: 'request-hash',
      shippingAddress: {
        fullName: 'Customer',
        email: 'customer@example.com',
        phone: '+251 911 123 456',
        address: '1 Market Street',
        city: 'Addis Ababa',
        region: 'Addis Ababa',
        postalCode: '1000',
        country: 'Ethiopia',
      },
      customer: {
        email: 'customer@example.com',
        firstName: 'First',
        lastName: 'Customer',
        phoneNumber: '+251911123456',
      },
      provider: 'mock',
      currency: 'USD',
    };

    it('creates server-priced snapshots and a pending attempt in one serializable transaction', async () => {
      const harness = createCheckoutHarness();

      const result = await harness.adapter.createPendingCheckout(input);

      expect(harness.isolationLevel).toBe('Serializable');
      expect(result.order.totalCents).toBe(5999);
      expect(result.payment.amountCents).toBe(5999);
      expect(harness.transaction.product.updateMany.mock.calls).toHaveLength(1);
      expect(harness.orderData[0]).toMatchObject({
        subtotalCents: 5000,
        shippingCents: 599,
        taxCents: 400,
        totalCents: 5999,
        items: {
          create: [
            {
              productId: 'product-id',
              unitPriceCents: 2500,
              quantity: 2,
            },
          ],
        },
      });
      expect(harness.paymentData[0]).toMatchObject({
        orderId: 'order-id',
        provider: 'mock',
        amountCents: 5999,
        currency: 'USD',
      });
      expect(harness.outboxData[0]).toMatchObject({
        type: 'checkout.payment_pending',
        payload: {
          orderId: 'order-id',
          paymentId: 'payment-id',
        },
      });
    });

    it('does not create an order or payment when inventory cannot be reserved', async () => {
      const harness = createCheckoutHarness({ reservationCount: 0 });

      await expect(
        harness.adapter.createPendingCheckout(input),
      ).rejects.toThrow('Insufficient stock');

      expect(harness.transaction.order.create.mock.calls).toHaveLength(0);
      expect(
        harness.transaction.paymentTransaction.create.mock.calls,
      ).toHaveLength(0);
      expect(harness.outboxData).toHaveLength(0);
    });

    it('rejects inactive products before making a reservation', async () => {
      const harness = createCheckoutHarness({ activeProduct: false });

      await expect(
        harness.adapter.createPendingCheckout(input),
      ).rejects.toThrow('no longer available');

      expect(harness.transaction.product.updateMany.mock.calls).toHaveLength(0);
      expect(harness.transaction.order.create.mock.calls).toHaveLength(0);
    });
  });
});
