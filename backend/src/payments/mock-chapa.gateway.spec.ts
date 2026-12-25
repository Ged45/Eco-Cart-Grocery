import { ServiceUnavailableException } from '@nestjs/common';
import { MockChapaGateway } from './mock-chapa.gateway';

const paymentInput = {
  orderId: 'order-id',
  merchantReference: 'EC123456789012345678',
  idempotencyKey: 'attempt-key',
  amountCents: 5999,
  currency: 'USD' as const,
  customer: {
    email: 'customer@example.com',
    firstName: 'First',
    lastName: 'Customer',
    phoneNumber: '+251911123456',
  },
};

describe('MockChapaGateway', () => {
  it('defaults to pending and uses server-side fixture outcomes', async () => {
    const pending = new MockChapaGateway();
    const fixture = new MockChapaGateway({ 'order-id': 'SUCCEEDED' });

    await expect(
      pending.verifyPayment({
        orderId: 'order-id',
        merchantReference: paymentInput.merchantReference,
        amountCents: 5999,
        currency: 'USD',
      }),
    ).resolves.toMatchObject({ status: 'PENDING' });
    await expect(
      fixture.verifyPayment({
        orderId: 'order-id',
        merchantReference: paymentInput.merchantReference,
        amountCents: 5999,
        currency: 'USD',
      }),
    ).resolves.toMatchObject({ status: 'SUCCEEDED' });
  });

  it('supports explicit success, failure, and pending test scenarios', async () => {
    const gateway = new MockChapaGateway();
    const base = {
      orderId: 'order-id',
      merchantReference: paymentInput.merchantReference,
      amountCents: 5999,
      currency: 'USD',
    };
    await expect(
      gateway.verifyPayment({ ...base, scenario: 'success' }),
    ).resolves.toMatchObject({ status: 'SUCCEEDED' });
    await expect(
      gateway.verifyPayment({ ...base, scenario: 'failure' }),
    ).resolves.toMatchObject({ status: 'FAILED' });
    await expect(
      gateway.verifyPayment({ ...base, scenario: 'pending' }),
    ).resolves.toMatchObject({ status: 'PENDING' });
  });

  it('does not simulate webhooks without the live signed Chapa adapter', async () => {
    const gateway = new MockChapaGateway();
    await expect(
      gateway.handleWebhook(Buffer.from('{}'), undefined),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
