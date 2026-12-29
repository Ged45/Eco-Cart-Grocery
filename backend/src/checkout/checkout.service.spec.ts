import { BadRequestException, ConflictException } from '@nestjs/common';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import type {
  CheckoutOrderPort,
  CheckoutOrderRecord,
  CreatePendingCheckoutInput,
} from '../orders/checkout-order.port';
import type { PaymentGateway } from '../payments/payment-gateway';
import type { PaymentResolution } from '../payments/payment-gateway';
import { PaymentService } from '../payments/payment.service';
import { CheckoutService } from './checkout.service';
import {
  CheckoutPaymentDto,
  ShippingAddressDto,
} from './dto/shipping-address.dto';

const shippingAddress: ShippingAddressDto = {
  fullName: 'Customer',
  email: 'customer@example.com',
  phone: '+251 911 123 456',
  address: '1 Market Street',
  city: 'Addis Ababa',
  region: 'Addis Ababa',
  postalCode: '1000',
  country: 'Ethiopia',
};

const paymentRequest: CheckoutPaymentDto = {
  provider: 'chapa',
  currency: 'USD',
  customer: {
    email: 'customer@example.com',
    firstName: 'First',
    lastName: 'Customer',
    phoneNumber: '+251 911 123 456',
  },
};

function createRecord(
  overrides: Partial<CheckoutOrderRecord> = {},
): CheckoutOrderRecord {
  return {
    order: {
      id: 'order-id',
      userId: 'user-id',
      status: OrderStatus.PENDING_PAYMENT,
      currency: 'USD',
      subtotalCents: 5000,
      shippingCents: 599,
      taxCents: 400,
      totalCents: 5999,
      reservationExpiresAt: new Date(Date.now() + 60_000),
      requestHash: '',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      items: [
        {
          productId: 'product-id',
          productName: 'Apples',
          unit: 'kg',
          unitPriceCents: 2500,
          quantity: 2,
        },
      ],
    },
    payment: {
      id: 'payment-id',
      provider: 'mock',
      providerRef: 'EC123456789012345678',
      attemptKey: 'stable-attempt-key',
      status: PaymentStatus.PENDING,
      amountCents: 5999,
      currency: 'USD',
    },
    checkoutUrl: null,
    ...overrides,
  };
}

function createGateway(): jest.Mocked<PaymentGateway> {
  return {
    provider: 'mock',
    initializePayment: jest.fn().mockResolvedValue({
      checkoutUrl: 'https://mock.chapa.invalid/checkout/EC123',
    }),
    verifyPayment: jest.fn(),
    cancelPayment: jest.fn(),
    handleWebhook: jest.fn(),
  };
}

function createPaymentService(
  orders: CheckoutOrderPort,
  gateway: PaymentGateway,
): PaymentService {
  const service = new PaymentService(orders, gateway);
  jest.spyOn(service, 'expireDueReservations').mockResolvedValue(undefined);
  return service;
}

function createOrders(record = createRecord()) {
  const orders: jest.Mocked<CheckoutOrderPort> = {
    findByIdempotencyKey: jest.fn(() => Promise.resolve(null)),
    findPendingCheckout: jest.fn(() => Promise.resolve(null)),
    createPendingCheckout: jest.fn((input: CreatePendingCheckoutInput) => {
      record.order.requestHash = input.requestHash;
      return Promise.resolve(record);
    }),
    saveCheckoutUrl: jest.fn(
      (_orderId: string, _paymentId: string, url: string) => {
        record.checkoutUrl = url;
        return Promise.resolve(url);
      },
    ),
    findPaymentForUser: jest.fn(() => Promise.resolve(null)),
    findPaymentByReference: jest.fn(() => Promise.resolve(null)),
    findExpiredPayments: jest.fn(() => Promise.resolve([])),
    applyPaymentResolution: jest.fn(
      (_paymentId: string, _resolution: PaymentResolution) => {
        void _paymentId;
        void _resolution;
        return Promise.resolve(record);
      },
    ),
    expirePaymentAfterCancellation: jest.fn(() => Promise.resolve(record)),
  };
  return orders;
}

describe('CheckoutService', () => {
  it('rejects missing idempotency keys before accessing persistence', async () => {
    const orders = createOrders();
    const gateway = createGateway();
    const paymentService = createPaymentService(orders, gateway);
    const service = new CheckoutService(orders, gateway, paymentService);

    await expect(
      service.submit('user-id', undefined, shippingAddress, paymentRequest),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(orders.findByIdempotencyKey.mock.calls).toHaveLength(0);
  });

  it('uses server-persisted totals and creates a stable payment attempt', async () => {
    const record = createRecord();
    const orders = createOrders(record);
    const gateway = createGateway();
    const service = new CheckoutService(
      orders,
      gateway,
      createPaymentService(orders, gateway),
    );

    const result = await service.submit(
      'user-id',
      'checkout-key-1',
      shippingAddress,
      paymentRequest,
    );

    expect(gateway.initializePayment.mock.calls[0][0]).toEqual({
      orderId: 'order-id',
      merchantReference: 'EC123456789012345678',
      idempotencyKey: 'stable-attempt-key',
      amountCents: 5999,
      currency: 'USD',
      customer: paymentRequest.customer,
    });
    expect(orders.createPendingCheckout.mock.calls[0][0]).toMatchObject({
      userId: 'user-id',
      idempotencyKey: 'checkout-key-1',
      provider: 'mock',
      customer: paymentRequest.customer,
    });
    expect(result).toMatchObject({
      id: 'order-id',
      status: OrderStatus.PENDING_PAYMENT,
      totalCents: 5999,
      payment: {
        status: PaymentStatus.PENDING,
        checkoutUrl: 'https://mock.chapa.invalid/checkout/EC123',
      },
    });
    expect(orders.saveCheckoutUrl.mock.calls[0]).toEqual([
      'order-id',
      'payment-id',
      'https://mock.chapa.invalid/checkout/EC123',
    ]);
  });

  it('returns the saved provider URL for an idempotent retry', async () => {
    const record = createRecord();
    const orders = createOrders(record);
    const gateway = createGateway();
    const service = new CheckoutService(
      orders,
      gateway,
      createPaymentService(orders, gateway),
    );

    const first = await service.submit(
      'user-id',
      'checkout-key-2',
      shippingAddress,
      paymentRequest,
    );
    record.checkoutUrl = 'https://mock.chapa.invalid/checkout/saved';
    orders.findByIdempotencyKey.mockResolvedValue(record);
    const retry = await service.submit(
      'user-id',
      'checkout-key-2',
      shippingAddress,
      paymentRequest,
    );

    expect(first.payment.checkoutUrl).toBe(
      'https://mock.chapa.invalid/checkout/EC123',
    );
    expect(retry.payment.checkoutUrl).toBe(
      'https://mock.chapa.invalid/checkout/saved',
    );
    expect(gateway.initializePayment.mock.calls).toHaveLength(1);
    expect(orders.createPendingCheckout.mock.calls).toHaveLength(1);
  });

  it('rejects reuse of an idempotency key with changed request data', async () => {
    const record = createRecord({
      checkoutUrl: 'https://saved.example/checkout',
    });
    record.order.requestHash = 'different-hash';
    const orders = createOrders(record);
    orders.findByIdempotencyKey.mockResolvedValue(record);
    const gateway = createGateway();
    const service = new CheckoutService(
      orders,
      gateway,
      createPaymentService(orders, gateway),
    );

    await expect(
      service.submit(
        'user-id',
        'checkout-key-3',
        shippingAddress,
        paymentRequest,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(gateway.initializePayment.mock.calls).toHaveLength(0);
  });

  it('retries an uncertain gateway initialization using the same provider key', async () => {
    const orders = createOrders();
    const gateway = createGateway();
    const paymentService = createPaymentService(orders, gateway);
    gateway.initializePayment
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({
        checkoutUrl: 'https://mock.chapa.invalid/checkout/retry',
      });
    orders.saveCheckoutUrl.mockResolvedValue(
      'https://mock.chapa.invalid/checkout/retry',
    );
    const service = new CheckoutService(orders, gateway, paymentService);

    await expect(
      service.submit(
        'user-id',
        'checkout-key-4',
        shippingAddress,
        paymentRequest,
      ),
    ).rejects.toThrow('timeout');

    await service.submit(
      'user-id',
      'checkout-key-4',
      shippingAddress,
      paymentRequest,
    );
    expect(gateway.initializePayment.mock.calls[0][0].idempotencyKey).toBe(
      gateway.initializePayment.mock.calls[1][0].idempotencyKey,
    );
  });

  it('does not contact the payment provider if the checkout transaction fails', async () => {
    const orders = createOrders();
    orders.createPendingCheckout.mockRejectedValue(
      new Error('transaction rolled back'),
    );
    const gateway = createGateway();
    const service = new CheckoutService(
      orders,
      gateway,
      createPaymentService(orders, gateway),
    );

    await expect(
      service.submit(
        'user-id',
        'checkout-key-6',
        shippingAddress,
        paymentRequest,
      ),
    ).rejects.toThrow('transaction rolled back');

    expect(gateway.initializePayment.mock.calls).toHaveLength(0);
  });

  it('keeps concurrent initializations on the same payment attempt', async () => {
    const orders = createOrders();
    const gateway = createGateway();
    const service = new CheckoutService(
      orders,
      gateway,
      createPaymentService(orders, gateway),
    );

    await Promise.all([
      service.submit(
        'user-id',
        'checkout-key-5',
        shippingAddress,
        paymentRequest,
      ),
      service.submit(
        'user-id',
        'checkout-key-5',
        shippingAddress,
        paymentRequest,
      ),
    ]);

    expect(gateway.initializePayment.mock.calls).toHaveLength(2);
    expect(
      gateway.initializePayment.mock.calls.map(
        ([input]) => input.idempotencyKey,
      ),
    ).toEqual(['stable-attempt-key', 'stable-attempt-key']);
  });
});
