import { BadGatewayException, NotFoundException } from '@nestjs/common';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import type { CheckoutOrderRecord } from '../orders/checkout-order.port';
import type { CheckoutOrderPort } from '../orders/checkout-order.port';
import type { PaymentGateway } from './payment-gateway';
import type { PaymentResolution } from './payment-gateway';
import { PaymentService } from './payment.service';

function createRecord(
  overrides: Partial<CheckoutOrderRecord> = {},
): CheckoutOrderRecord {
  return {
    order: {
      id: 'order-id',
      userId: 'owner-id',
      status: OrderStatus.PENDING_PAYMENT,
      currency: 'USD',
      subtotalCents: 5000,
      shippingCents: 599,
      taxCents: 400,
      totalCents: 5999,
      reservationExpiresAt: new Date(Date.now() + 60_000),
      requestHash: 'request-hash',
      createdAt: new Date(),
      items: [],
    },
    payment: {
      id: 'payment-id',
      provider: 'mock',
      providerRef: 'EC123456789012345678',
      attemptKey: 'attempt-key',
      status: PaymentStatus.PENDING,
      amountCents: 5999,
      currency: 'USD',
    },
    checkoutUrl: null,
    ...overrides,
  };
}

function createOrders(record: CheckoutOrderRecord) {
  const orders: jest.Mocked<CheckoutOrderPort> = {
    findByIdempotencyKey: jest.fn().mockResolvedValue(null),
    findPendingCheckout: jest.fn().mockResolvedValue(null),
    createPendingCheckout: jest.fn().mockResolvedValue(record),
    saveCheckoutUrl: jest.fn().mockResolvedValue(''),
    findPaymentForUser: jest.fn().mockResolvedValue(record),
    findPaymentByReference: jest.fn().mockResolvedValue(record),
    findExpiredPayments: jest.fn().mockResolvedValue([]),
    applyPaymentResolution: jest.fn(
      (_paymentId: string, status: PaymentResolution) =>
        Promise.resolve({
          ...record,
          payment: {
            ...record.payment,
            status:
              status === 'SUCCEEDED'
                ? PaymentStatus.SUCCEEDED
                : status === 'FAILED'
                  ? PaymentStatus.FAILED
                  : PaymentStatus.PENDING,
          },
          order: {
            ...record.order,
            status:
              status === 'SUCCEEDED'
                ? OrderStatus.CONFIRMED
                : status === 'FAILED'
                  ? OrderStatus.CANCELLED
                  : OrderStatus.PENDING_PAYMENT,
          },
        }),
    ),
    expirePaymentAfterCancellation: jest.fn().mockResolvedValue({
      ...record,
      payment: { ...record.payment, status: PaymentStatus.FAILED },
      order: { ...record.order, status: OrderStatus.EXPIRED },
    }),
  };
  return orders;
}

function createGateway(
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' = 'PENDING',
): jest.Mocked<PaymentGateway> {
  return {
    provider: 'mock',
    initializePayment: jest.fn(),
    verifyPayment: jest.fn().mockResolvedValue({
      status,
      merchantReference: 'EC123456789012345678',
      amountCents: 5999,
      currency: 'USD',
    }),
    cancelPayment: jest.fn().mockResolvedValue({
      status: 'FAILED',
      merchantReference: 'EC123456789012345678',
      amountCents: 5999,
      currency: 'USD',
    }),
    handleWebhook: jest.fn(),
  };
}

describe('PaymentService', () => {
  it('only verifies an attempt that belongs to the authenticated user', async () => {
    const orders = createOrders(createRecord());
    orders.findPaymentForUser.mockResolvedValue(null);
    const gateway = createGateway();
    const service = new PaymentService(orders, gateway);

    await expect(
      service.verifyForUser('another-user', 'EC123456789012345678'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(gateway.verifyPayment.mock.calls).toHaveLength(0);
  });

  it.each([
    ['SUCCEEDED', PaymentStatus.SUCCEEDED, OrderStatus.CONFIRMED],
    ['FAILED', PaymentStatus.FAILED, OrderStatus.CANCELLED],
    ['PENDING', PaymentStatus.PENDING, OrderStatus.PENDING_PAYMENT],
  ] as const)(
    'applies only the verified %s result',
    async (resolution, paymentStatus, orderStatus) => {
      const record = createRecord();
      const orders = createOrders(record);
      const service = new PaymentService(orders, createGateway(resolution));

      const result = await service.verifyForUser(
        'owner-id',
        'EC123456789012345678',
      );

      expect(orders.applyPaymentResolution.mock.calls[0]).toEqual([
        'payment-id',
        resolution,
      ]);
      expect(result).toMatchObject({
        orderId: 'order-id',
        orderStatus,
        payment: { status: paymentStatus },
      });
    },
  );

  it('does not transition state if provider verification data mismatches', async () => {
    const orders = createOrders(createRecord());
    const gateway = createGateway();
    gateway.verifyPayment.mockResolvedValue({
      status: 'SUCCEEDED',
      merchantReference: 'different-reference',
      amountCents: 5999,
      currency: 'USD',
    });
    const service = new PaymentService(orders, gateway);

    await expect(
      service.verifyForUser('owner-id', 'EC123456789012345678'),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(orders.applyPaymentResolution.mock.calls).toHaveLength(0);
  });

  it('expires the stock reservation without trusting a late success result', async () => {
    const expiredRecord = createRecord({
      order: {
        ...createRecord().order,
        reservationExpiresAt: new Date(Date.now() - 1),
      },
    });
    const orders = createOrders(expiredRecord);
    const gateway = createGateway('SUCCEEDED');
    const service = new PaymentService(orders, gateway);

    const result = await service.verifyForUser(
      'owner-id',
      'EC123456789012345678',
    );

    expect(gateway.verifyPayment.mock.calls).toHaveLength(0);
    expect(gateway.cancelPayment.mock.calls).toHaveLength(1);
    expect(orders.expirePaymentAfterCancellation.mock.calls[0]).toEqual([
      'payment-id',
    ]);
    expect(result.orderStatus).toBe(OrderStatus.EXPIRED);
  });

  it('releases expired inventory only after provider cancellation is confirmed', async () => {
    const record = createRecord({
      order: {
        ...createRecord().order,
        reservationExpiresAt: new Date(Date.now() - 1),
      },
    });
    const orders = createOrders(record);
    orders.findExpiredPayments.mockResolvedValue([record]);
    const gateway = createGateway();
    const service = new PaymentService(orders, gateway);

    await service.expireDueReservations();

    expect(gateway.cancelPayment.mock.calls).toHaveLength(1);
    expect(orders.expirePaymentAfterCancellation.mock.calls[0]).toEqual([
      'payment-id',
    ]);
  });

  it('confirms a late success while its stock reservation is still held', async () => {
    const record = createRecord({
      order: {
        ...createRecord().order,
        reservationExpiresAt: new Date(Date.now() - 1),
      },
    });
    const orders = createOrders(record);
    orders.findExpiredPayments.mockResolvedValue([record]);
    const gateway = createGateway();
    gateway.cancelPayment.mockResolvedValue({
      status: 'SUCCEEDED',
      merchantReference: 'EC123456789012345678',
      amountCents: 5999,
      currency: 'USD',
    });
    const service = new PaymentService(orders, gateway);

    await service.expireDueReservations();

    expect(orders.applyPaymentResolution.mock.calls[0]).toEqual([
      'payment-id',
      'SUCCEEDED',
    ]);
    expect(orders.expirePaymentAfterCancellation.mock.calls).toHaveLength(0);
  });

  it('keeps the reservation if the provider still reports pending after cancel', async () => {
    const record = createRecord({
      order: {
        ...createRecord().order,
        reservationExpiresAt: new Date(Date.now() - 1),
      },
    });
    const orders = createOrders(record);
    orders.findExpiredPayments.mockResolvedValue([record]);
    const gateway = createGateway();
    gateway.cancelPayment.mockResolvedValue({
      status: 'PENDING',
      merchantReference: 'EC123456789012345678',
      amountCents: 5999,
      currency: 'USD',
    });
    const service = new PaymentService(orders, gateway);

    await service.expireDueReservations();

    expect(orders.expirePaymentAfterCancellation.mock.calls).toHaveLength(0);
    expect(orders.applyPaymentResolution.mock.calls).toHaveLength(0);
  });
});
