import { BadGatewayException, Logger } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { LiveChapaGateway } from './live-chapa.gateway';

function createConfig() {
  const values: Record<string, string> = {
    CHAPA_ENV: 'chapa',
    CHAPA_MODE: 'test',
    CHAPA_SECRET_KEY: 'test-secret',
    CHAPA_WEBHOOK_SECRET: 'webhook-secret',
    CHAPA_BASE_URL: 'https://api.chapa.global',
    CHAPA_CALLBACK_URL:
      'https://shop.example.com/api/v1/payments/chapa/webhook',
    CHAPA_RETURN_URL: 'https://shop.example.com/checkout/return',
  };
  return {
    get: (key: string) => values[key],
  } as ConstructorParameters<typeof LiveChapaGateway>[0];
}

function response(payload: unknown, ok = true): Response {
  return {
    ok,
    json: () => Promise.resolve(payload),
  } as unknown as Response;
}

describe('LiveChapaGateway', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('initializes hosted checkout using integer cents and the stable key', async () => {
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: { checkout_url: 'https://checkout.chapa.co/redirect/123' },
      }),
    );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.initializePayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        idempotencyKey: 'stable-attempt-key',
        amountCents: 5999,
        currency: 'USD',
        customer: {
          email: 'customer@example.com',
          firstName: 'First',
          lastName: 'Customer',
          phoneNumber: '+251911123456',
        },
      }),
    ).resolves.toEqual({
      checkoutUrl: 'https://checkout.chapa.co/redirect/123',
    });

    const [url, options] = fetch.mock.calls[0];
    expect(url).toEqual(new URL('https://api.chapa.global/v2/payments/hosted'));
    expect(options?.headers).toMatchObject({
      Authorization: 'Bearer test-secret',
      'Idempotency-Key': 'stable-attempt-key',
    });
    if (typeof options?.body !== 'string') {
      throw new Error('Expected Chapa request body to be serialized JSON.');
    }
    expect(JSON.parse(options.body)).toMatchObject({
      amount: 5999,
      currency: 'USD',
      merchant_reference: 'EC123456789012345678',
      customer: {
        email: 'customer@example.com',
        first_name: 'First',
        last_name: 'Customer',
        phone_number: '251911123456',
      },
    });
  });

  it('accepts a verified result only when amount, currency and reference match', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'SUCCESS',
          merchant_reference: 'EC123456789012345678',
          amount: 5999,
          currency: 'USD',
        },
      }),
    );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.verifyPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 5999,
        currency: 'USD',
      }),
    ).resolves.toMatchObject({ status: 'SUCCEEDED' });

    const mismatch = new LiveChapaGateway(createConfig());
    jest.restoreAllMocks();
    jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'SUCCESS',
          merchant_reference: 'EC123456789012345678',
          amount: 100,
          currency: 'USD',
        },
      }),
    );
    await expect(
      mismatch.verifyPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 5999,
        currency: 'USD',
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('accepts equivalent amount, currency, reference and status forms', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'success',
          merchant_referece: ' EC123456789012345678 ',
          amount: '5999',
          currency: 'usd',
        },
      }),
    );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.verifyPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 5999,
        currency: 'USD',
      }),
    ).resolves.toEqual({
      status: 'SUCCEEDED',
      merchantReference: 'EC123456789012345678',
      amountCents: 5999,
      currency: 'USD',
    });
  });

  it('accepts a paid amount that includes the Chapa service fee', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'SUCCESS',
          merchant_reference: 'EC123456789012345678',
          amount: 1166,
          service_fee: 28,
          currency: 'ETB',
        },
      }),
    );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.verifyPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 1138,
        currency: 'ETB',
      }),
    ).resolves.toEqual({
      status: 'SUCCEEDED',
      merchantReference: 'EC123456789012345678',
      amountCents: 1138,
      currency: 'ETB',
    });
  });

  it('rejects a paid amount whose difference is not the reported service fee', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'SUCCESS',
          merchant_reference: 'EC123456789012345678',
          amount: 1166,
          service_fee: 100,
          currency: 'ETB',
        },
      }),
    );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.verifyPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 1138,
        currency: 'ETB',
      }),
    ).rejects.toThrow(
      'Chapa payment state did not match the stored attempt (amount).',
    );
  });

  it('accepts a decimal amount in major units and a case-insensitive reference', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'SUCCESS',
          merchant_reference: 'ec123456789012345678',
          amount: '59.99',
          currency: 'etb',
        },
      }),
    );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.verifyPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 5999,
        currency: 'ETB',
      }),
    ).resolves.toMatchObject({ status: 'SUCCEEDED', amountCents: 5999 });
  });

  it('maps lower-case Chapa failure statuses to FAILED', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'cancelled',
          merchant_reference: 'EC123456789012345678',
          amount: 5999,
          currency: 'USD',
        },
      }),
    );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.verifyPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 5999,
        currency: 'USD',
      }),
    ).resolves.toMatchObject({ status: 'FAILED' });
  });

  it('logs stored and returned fields when verification does not match', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'SUCCESS',
          merchant_reference: 'EC999999999999999999',
          amount: '100',
          currency: 'ETB',
        },
      }),
    );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.verifyPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 5999,
        currency: 'USD',
      }),
    ).rejects.toThrow(
      'Chapa payment state did not match the stored attempt (merchant_reference, amount, currency).',
    );

    expect(warn).toHaveBeenCalledTimes(1);
    const logged = String(warn.mock.calls[0][0]);
    expect(logged).toContain('merchant_reference, amount, currency');
    expect(logged).toContain('merchantReference:string:"EC123456789012345678"');
    expect(logged).toContain('amountCents:number:5999');
    expect(logged).toContain('currency:string:"USD"');
    expect(logged).toContain('merchant_reference:string:"EC999999999999999999"');
    expect(logged).toContain('amount:string:"100"');
    expect(logged).toContain('currency:string:"ETB"');
    expect(logged).not.toContain('test-secret');
    expect(logged).not.toContain('webhook-secret');
  });

  it('cancels expired hosted links and confirms provider-side terminal state', async () => {
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'CANCELLED',
          merchant_reference: 'EC123456789012345678',
          amount: 5999,
          currency: 'USD',
        },
      }),
    );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.cancelPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 5999,
        currency: 'USD',
      }),
    ).resolves.toMatchObject({ status: 'FAILED' });

    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT' });
    expect(fetch.mock.calls[0][0]).toEqual(
      new URL(
        'https://api.chapa.global/v2/payments/EC123456789012345678/cancel',
      ),
    );
  });

  it('verifies the payment if Chapa rejects cancellation because it is already terminal', async () => {
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        response(
          { status: 'error', message: 'Payment is already complete' },
          false,
        ),
      )
      .mockResolvedValueOnce(
        response({
          status: 'success',
          data: {
            status: 'SUCCESS',
            merchant_reference: 'EC123456789012345678',
            amount: 5999,
            currency: 'USD',
          },
        }),
      );
    const gateway = new LiveChapaGateway(createConfig());

    await expect(
      gateway.cancelPayment({
        orderId: 'order-id',
        merchantReference: 'EC123456789012345678',
        amountCents: 5999,
        currency: 'USD',
      }),
    ).resolves.toMatchObject({ status: 'SUCCEEDED' });

    expect(fetch.mock.calls).toHaveLength(2);
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT' });
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: 'GET' });
  });

  it('authenticates raw-body webhooks with a constant-time HMAC comparison', async () => {
    const gateway = new LiveChapaGateway(createConfig());
    const body = Buffer.from(
      JSON.stringify({
        webhook_type: 'payment',
        event: 'payment.success',
        merchant_reference: 'EC123456789012345678',
        mode: 'test',
        status: 'SUCCESS',
      }),
    );
    const signature = createHmac('sha256', 'webhook-secret')
      .update(body)
      .digest('hex');

    await expect(gateway.handleWebhook(body, signature)).resolves.toEqual({
      merchantReference: 'EC123456789012345678',
      mode: 'test',
    });
    await expect(
      gateway.handleWebhook(body, '0'.repeat(64)),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('does not accept webhook status as payment proof', async () => {
    const gateway = new LiveChapaGateway(createConfig());
    const body = Buffer.from(
      JSON.stringify({
        webhook_type: 'payment',
        event: 'payment.success',
        merchant_reference: 'EC123456789012345678',
        status: 'SUCCESS',
      }),
    );
    const signature = createHmac('sha256', 'webhook-secret')
      .update(body)
      .digest('hex');
    const verify = jest.spyOn(global, 'fetch').mockResolvedValue(
      response({
        status: 'success',
        data: {
          status: 'PENDING',
          merchant_reference: 'EC123456789012345678',
          amount: 5999,
          currency: 'USD',
        },
      }),
    );

    await gateway.handleWebhook(body, signature);
    await gateway.verifyPayment({
      orderId: 'order-id',
      merchantReference: 'EC123456789012345678',
      amountCents: 5999,
      currency: 'USD',
    });

    expect(verify).toHaveBeenCalledTimes(1);
    expect(verify.mock.calls[0][1]).toMatchObject({ method: 'GET' });
  });
});
