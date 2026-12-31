import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { JwtAuthGuard } from './../src/auth/jwt-auth.guard';
import { PAYMENT_GATEWAY } from './../src/payments/payment-gateway';
import type {
  PaymentGateway,
  PaymentResolution,
} from './../src/payments/payment-gateway';
import { PrismaService } from './../src/prisma/prisma.service';

jest.setTimeout(30000);
// The e2e process uses CommonJS ts-jest, while @nestjs/config v12 is ESM-only.
jest.mock('@nestjs/config', () => {
  const nestCommon =
    jest.requireActual<typeof import('@nestjs/common')>('@nestjs/common');

  class TestConfigService {
    get(key: string): string | undefined {
      return process.env[key];
    }
  }

  class TestConfigModule {}
  nestCommon.Module({
    providers: [TestConfigService],
    exports: [TestConfigService],
  })(TestConfigModule);

  return {
    ConfigModule: {
      forRoot: () => ({ module: TestConfigModule, global: true }),
    },
    ConfigService: TestConfigService,
  };
});

const TEST_DATABASE_NAME = 'ecocart_test';

interface CartItemContract {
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

interface CartContract {
  id: string;
  items: CartItemContract[];
  totalItems: number;
  subtotalCents: number;
  updatedAt: string;
}

interface QuoteContract {
  currency: 'USD';
  lines: Array<
    Omit<CartItemContract, 'id' | 'slug' | 'unit' | 'imageUrl'> & {
      itemId: string;
    }
  >;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
}

interface CheckoutContract {
  id: string;
  status: string;
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  items: Array<{
    productId: string;
    productName: string;
    unitPriceCents: number;
    quantity: number;
  }>;
  payment: {
    status: string;
    transactionReference: string;
    checkoutUrl: string;
  };
}

interface PaymentVerificationContract {
  orderId: string;
  orderStatus: string;
  payment: { status: string };
}

function responseBody<T>(response: { body: unknown }): T {
  return response.body as T;
}

function assertIsolatedTestDatabase(): void {
  for (const variable of ['DATABASE_URL', 'DIRECT_URL']) {
    const connectionString = process.env[variable];
    if (!connectionString) {
      throw new Error(`${variable} must target the isolated e2e database.`);
    }

    let url: URL;
    try {
      url = new URL(connectionString);
    } catch {
      throw new Error(`${variable} must target the isolated e2e database.`);
    }

    const databaseName = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      databaseName !== TEST_DATABASE_NAME
    ) {
      throw new Error(
        `${variable} must use a loopback host and the ${TEST_DATABASE_NAME} database.`,
      );
    }
  }
}

describe('Cart and checkout HTTP (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let prisma: PrismaService | undefined;
  let categoryId: string;
  const customerIds = new Set<string>();
  const productIds = new Set<string>();
  const tokenUsers = new Map<string, string>();
  let paymentResolution: PaymentResolution = 'PENDING';

  const initializePayment = jest.fn<PaymentGateway['initializePayment']>(
    (input) =>
      Promise.resolve({
        checkoutUrl: `https://payments.example.test/${input.merchantReference}`,
      }),
  );
  const verifyPayment = jest.fn<PaymentGateway['verifyPayment']>((input) =>
    Promise.resolve({
      status: paymentResolution,
      merchantReference: input.merchantReference,
      amountCents: input.amountCents,
      currency: input.currency,
    }),
  );
  const cancelPayment = jest.fn<PaymentGateway['cancelPayment']>((input) =>
    Promise.resolve({
      status: paymentResolution,
      merchantReference: input.merchantReference,
      amountCents: input.amountCents,
      currency: input.currency,
    }),
  );
  const testGateway: PaymentGateway = {
    provider: 'mock',
    mode: 'test',
    initializePayment,
    verifyPayment,
    cancelPayment,
    handleWebhook: () =>
      Promise.resolve({
        merchantReference: 'test-reference',
        mode: 'test',
      }),
  };
  const testJwtGuard = {
    canActivate(context: ExecutionContext): boolean {
      const request = context.switchToHttp().getRequest<Request>();
      const authorization = request.headers.authorization;
      const separator = authorization?.search(/\s/);
      const token =
        separator !== undefined &&
        authorization?.slice(0, separator).toLowerCase() === 'bearer'
          ? authorization.slice(separator).trim()
          : undefined;
      const userId = token ? tokenUsers.get(token) : undefined;
      if (!userId) {
        throw new UnauthorizedException();
      }

      Object.assign(request, { user: { sub: userId } });
      return true;
    },
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(testJwtGuard)
      .overrideProvider(PAYMENT_GATEWAY)
      .useValue(testGateway)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.enableCors({
      origin: process.env.FRONTEND_URL ?? 'http://localhost:5173',
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    });
    await app.init();

    prisma = app.get(PrismaService);
    const category = await prisma.category.create({
      data: {
        name: 'E2E fixtures',
        slug: `e2e-${randomUUID()}`,
      },
      select: { id: true },
    });
    categoryId = category.id;
  });

  beforeEach(() => {
    paymentResolution = 'PENDING';
    initializePayment.mockClear();
    verifyPayment.mockClear();
    cancelPayment.mockClear();
  });

  afterAll(async () => {
    try {
      if (prisma) {
        const users = [...customerIds];
        const orders = await prisma.order.findMany({
          where: { userId: { in: users } },
          select: { id: true },
        });
        const orderIds = orders.map((order) => order.id);
        const carts = await prisma.cart.findMany({
          where: { userId: { in: users } },
          select: { id: true },
        });
        const cartIds = carts.map((cart) => cart.id);

        await prisma.$transaction(async (transaction) => {
          for (const orderId of orderIds) {
            await transaction.outboxEvent.deleteMany({
              where: {
                payload: { path: ['orderId'], equals: orderId },
              },
            });
          }

          await transaction.paymentTransaction.deleteMany({
            where: { orderId: { in: orderIds } },
          });
          await transaction.order.deleteMany({
            where: { id: { in: orderIds } },
          });
          await transaction.cartItem.deleteMany({
            where: { cartId: { in: cartIds } },
          });
          await transaction.cart.deleteMany({
            where: { id: { in: cartIds } },
          });
          await transaction.product.deleteMany({
            where: { id: { in: [...productIds] } },
          });
          if (categoryId) {
            await transaction.category.deleteMany({
              where: { id: categoryId },
            });
          }
          await transaction.user.deleteMany({
            where: { id: { in: users } },
          });
        });

        const remainingCounts = await Promise.all([
          prisma.user.count({ where: { id: { in: users } } }),
          prisma.cart.count({ where: { id: { in: cartIds } } }),
          prisma.product.count({ where: { id: { in: [...productIds] } } }),
          prisma.order.count({ where: { id: { in: orderIds } } }),
          prisma.paymentTransaction.count({
            where: { orderId: { in: orderIds } },
          }),
          categoryId
            ? prisma.category.count({ where: { id: categoryId } })
            : Promise.resolve(0),
        ]);
        if (remainingCounts.some((count) => count !== 0)) {
          throw new Error('E2E fixture cleanup left test records behind.');
        }
      }
    } finally {
      await app?.close();
    }
  });

  function database(): PrismaService {
    if (!prisma) {
      throw new Error('The e2e database was not initialized.');
    }
    return prisma;
  }

  async function createCustomer(): Promise<{ id: string; token: string }> {
    const db = database();
    const token = `test-${randomUUID()}`;
    const user = await db.user.create({
      data: {
        fullName: 'E2E Customer',
        email: `${randomUUID()}@example.test`,
        passwordHash: 'test-only-hash',
      },
      select: { id: true },
    });
    customerIds.add(user.id);
    tokenUsers.set(token, user.id);
    return { id: user.id, token };
  }

  async function createProduct(options?: {
    priceCents?: number;
    stock?: number;
    isActive?: boolean;
  }): Promise<{ id: string }> {
    const db = database();
    const product = await db.product.create({
      data: {
        name: 'E2E Product',
        slug: `e2e-${randomUUID()}`,
        categoryId,
        unit: 'each',
        priceCents: options?.priceCents ?? 2500,
        stock: options?.stock ?? 10,
        isActive: options?.isActive ?? true,
      },
      select: { id: true },
    });
    productIds.add(product.id);
    return product;
  }

  function auth(token: string): { Authorization: string } {
    return { Authorization: `Bearer ${token}` };
  }

  function checkoutBody() {
    return {
      shippingAddress: {
        fullName: 'Ada Lovelace',
        email: 'ada@example.test',
        phone: '+44 20 7946 0958',
        address: '12 St James Square',
        city: 'London',
        region: 'Greater London',
        postalCode: 'SW1Y 4LB',
        country: 'United Kingdom',
      },
      payment: {
        provider: 'chapa',
        currency: 'USD',
        customer: {
          email: 'ada@example.test',
          firstName: 'Ada',
          lastName: 'Lovelace',
          phoneNumber: '+44 20 7946 0958',
        },
      },
    };
  }

  function submitCheckout(
    token: string,
    idempotencyKey: string,
    body = checkoutBody(),
  ) {
    if (!app) {
      throw new Error('The e2e application was not initialized.');
    }
    return request(app.getHttpServer())
      .post('/api/v1/checkout')
      .set(auth(token))
      .set('Idempotency-Key', idempotencyKey)
      .send(body);
  }

  it('keeps the existing health route under the global API prefix', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    await request(app.getHttpServer())
      .get('/api/v1')
      .expect(200)
      .expect('Hello World!');
  });

  it('rejects unauthenticated cart and checkout requests', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    await request(app.getHttpServer()).get('/api/v1/cart').expect(401);
    await request(app.getHttpServer()).get('/api/v1/cart/quote').expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .send({ productId: randomUUID(), quantity: 1 })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/checkout')
      .send(checkoutBody())
      .expect(401);

    const origin = process.env.FRONTEND_URL ?? 'http://localhost:5173';
    const preflight = await request(app.getHttpServer())
      .options('/api/v1/checkout')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,idempotency-key')
      .expect(204);
    expect(
      preflight.headers['access-control-allow-headers'].toLowerCase(),
    ).toContain('idempotency-key');
  });

  it('serves React cart contracts and exercises item ownership and CRUD', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    const owner = await createCustomer();
    const otherCustomer = await createCustomer();
    const product = await createProduct({ stock: 5 });

    const emptyCart = await request(app.getHttpServer())
      .get('/api/v1/cart')
      .set(auth(owner.token))
      .expect(200);
    const emptyCartContract = responseBody<CartContract>(emptyCart);
    expect(emptyCartContract).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        items: [],
        totalItems: 0,
        subtotalCents: 0,
        updatedAt: expect.any(String),
      }),
    );

    const added = await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(owner.token))
      .send({ productId: product.id, quantity: 2 })
      .expect(201);
    const addedContract = responseBody<CartContract>(added);
    expect(addedContract.items[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        productId: product.id,
        name: 'E2E Product',
        slug: expect.any(String),
        unit: 'each',
        imageUrl: null,
        unitPriceCents: 2500,
        quantity: 2,
        lineTotalCents: 5000,
        available: true,
      }),
    );
    const itemId = addedContract.items[0].id;

    const incremented = await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(owner.token))
      .send({ productId: product.id, quantity: 1 })
      .expect(201);
    expect(responseBody<CartContract>(incremented).items[0].quantity).toBe(3);

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/cart/items/${itemId}`)
      .set(auth(owner.token))
      .send({ quantity: 4 })
      .expect(200);
    const updatedContract = responseBody<CartContract>(updated);
    expect(updatedContract.items[0].quantity).toBe(4);
    expect(updatedContract.items[0].lineTotalCents).toBe(10000);

    await request(app.getHttpServer())
      .patch(`/api/v1/cart/items/${itemId}`)
      .set(auth(owner.token))
      .send({ quantity: 0 })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(owner.token))
      .send({ productId: product.id, quantity: 1.5 })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(owner.token))
      .send({ productId: product.id, quantity: 6 })
      .expect(409);
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(owner.token))
      .send({ productId: randomUUID(), quantity: 1 })
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(owner.token))
      .send({ productId: product.id, quantity: 1, userId: otherCustomer.id })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/cart/items/${itemId}`)
      .set(auth(otherCustomer.token))
      .send({ quantity: 1 })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/cart/items/${itemId}`)
      .set(auth(otherCustomer.token))
      .expect(404);

    const inactiveProduct = await createProduct({ isActive: false });
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(owner.token))
      .send({ productId: inactiveProduct.id, quantity: 1 })
      .expect(409);

    const removed = await request(app.getHttpServer())
      .delete(`/api/v1/cart/items/${itemId}`)
      .set(auth(owner.token))
      .expect(200);
    expect(responseBody<CartContract>(removed).items).toEqual([]);
  });

  it('returns quote response contracts with exact shipping and tax boundaries', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    const customer = await createCustomer();
    const fiftyDollarProduct = await createProduct({
      priceCents: 5000,
      stock: 4,
    });
    const added = await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(customer.token))
      .send({ productId: fiftyDollarProduct.id, quantity: 1 })
      .expect(201);

    const atBoundary = await request(app.getHttpServer())
      .get('/api/v1/cart/quote')
      .set(auth(customer.token))
      .expect(200);
    const addedContract = responseBody<CartContract>(added);
    const boundaryQuote = responseBody<QuoteContract>(atBoundary);
    expect(boundaryQuote).toEqual({
      currency: 'USD',
      lines: [
        {
          itemId: addedContract.items[0].id,
          productId: fiftyDollarProduct.id,
          name: 'E2E Product',
          quantity: 1,
          unitPriceCents: 5000,
          lineTotalCents: 5000,
          available: true,
        },
      ],
      subtotalCents: 5000,
      shippingCents: 599,
      taxCents: 400,
      totalCents: 5999,
    });

    await request(app.getHttpServer())
      .patch(`/api/v1/cart/items/${addedContract.items[0].id}`)
      .set(auth(customer.token))
      .send({ quantity: 2 })
      .expect(200);
    const aboveBoundary = await request(app.getHttpServer())
      .get('/api/v1/cart/quote')
      .set(auth(customer.token))
      .expect(200);
    expect(responseBody<QuoteContract>(aboveBoundary)).toMatchObject({
      subtotalCents: 10000,
      shippingCents: 0,
      taxCents: 800,
      totalCents: 10800,
    });

    const roundingCustomer = await createCustomer();
    const roundingProduct = await createProduct({ priceCents: 7 });
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(roundingCustomer.token))
      .send({ productId: roundingProduct.id, quantity: 1 })
      .expect(201);
    const rounded = await request(app.getHttpServer())
      .get('/api/v1/cart/quote')
      .set(auth(roundingCustomer.token))
      .expect(200);
    expect(responseBody<QuoteContract>(rounded)).toMatchObject({
      subtotalCents: 7,
      shippingCents: 599,
      taxCents: 1,
      totalCents: 607,
    });
  });

  it('validates checkout input, requires an idempotency key, and rejects client totals', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    const customer = await createCustomer();

    await submitCheckout(customer.token, 'empty-cart-key').expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/checkout')
      .set(auth(customer.token))
      .send(checkoutBody())
      .expect(400);

    const invalidShipping = checkoutBody();
    invalidShipping.shippingAddress.email = 'not-an-email';
    await submitCheckout(
      customer.token,
      'invalid-address',
      invalidShipping,
    ).expect(400);

    const product = await createProduct();
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(customer.token))
      .send({ productId: product.id, quantity: 1 })
      .expect(201);
    const manipulatedTotals = {
      ...checkoutBody(),
      totalCents: 1,
      unitPriceCents: 1,
    };
    await submitCheckout(
      customer.token,
      'manipulated-total',
      manipulatedTotals,
    ).expect(400);

    const rawCardRequest = {
      ...checkoutBody(),
      payment: {
        ...checkoutBody().payment,
        cardNumber: 'test-only-no-card',
        cvv: 'not-stored',
      },
    };
    await submitCheckout(
      customer.token,
      'raw-card-input',
      rawCardRequest,
    ).expect(400);
    const db = database();
    expect(await db.order.count({ where: { userId: customer.id } })).toBe(0);
  });

  it('persists immutable order snapshots and clears purchased cart items on success', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    const customer = await createCustomer();
    const product = await createProduct({ priceCents: 2500, stock: 5 });
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(customer.token))
      .send({ productId: product.id, quantity: 2 })
      .expect(201);

    const checkout = await submitCheckout(
      customer.token,
      'successful-checkout',
    ).expect(201);
    const checkoutContract = responseBody<CheckoutContract>(checkout);
    expect(checkoutContract).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        status: 'PENDING_PAYMENT',
        currency: 'USD',
        subtotalCents: 5000,
        shippingCents: 599,
        taxCents: 400,
        totalCents: 5999,
        items: [
          expect.objectContaining({
            productId: product.id,
            productName: 'E2E Product',
            unitPriceCents: 2500,
            quantity: 2,
          }),
        ],
        payment: expect.objectContaining({
          status: 'PENDING',
          transactionReference: expect.any(String),
          checkoutUrl: expect.stringContaining(
            'https://payments.example.test/',
          ),
        }),
      }),
    );

    const db = database();
    expect(
      (await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock,
    ).toBe(3);
    paymentResolution = 'SUCCEEDED';
    const verified = await request(app.getHttpServer())
      .post(
        `/api/v1/payments/${checkoutContract.payment.transactionReference}/verify`,
      )
      .set(auth(customer.token))
      .expect(201);

    const verifiedContract =
      responseBody<PaymentVerificationContract>(verified);
    expect(verifiedContract).toMatchObject({
      orderId: checkoutContract.id,
      orderStatus: 'CONFIRMED',
      payment: { status: 'SUCCEEDED' },
    });
    const order = await db.order.findUniqueOrThrow({
      where: { id: checkoutContract.id },
      include: { items: true, payments: true },
    });
    expect(order.items[0]).toMatchObject({
      productId: product.id,
      productName: 'E2E Product',
      unitPriceCents: 2500,
      quantity: 2,
    });
    expect(order.payments[0].status).toBe('SUCCEEDED');

    const cart = await request(app.getHttpServer())
      .get('/api/v1/cart')
      .set(auth(customer.token))
      .expect(200);
    expect(responseBody<CartContract>(cart).items).toEqual([]);
    const stateEvents = await db.outboxEvent.findMany({
      where: {
        type: 'order.payment_succeeded',
        payload: { path: ['orderId'], equals: checkoutContract.id },
      },
    });
    expect(stateEvents).toHaveLength(1);
  });

  it('returns an existing result for a matching idempotency key and rejects changed payloads', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    const customer = await createCustomer();
    const product = await createProduct();
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(customer.token))
      .send({ productId: product.id, quantity: 1 })
      .expect(201);

    const first = await submitCheckout(
      customer.token,
      'same-request-key',
    ).expect(201);
    const retry = await submitCheckout(
      customer.token,
      'same-request-key',
    ).expect(201);
    const firstContract = responseBody<CheckoutContract>(first);
    const retryContract = responseBody<CheckoutContract>(retry);
    expect(retryContract.id).toBe(firstContract.id);
    expect(retryContract.payment.transactionReference).toBe(
      firstContract.payment.transactionReference,
    );
    await submitCheckout(customer.token, 'same-request-key', {
      ...checkoutBody(),
      shippingAddress: {
        ...checkoutBody().shippingAddress,
        fullName: 'Different Customer',
      },
    }).expect(409);

    const db = database();
    expect(await db.order.count({ where: { userId: customer.id } })).toBe(1);
  });

  it('preserves pending reservations and releases failed reservations exactly once', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    const pendingCustomer = await createCustomer();
    const pendingProduct = await createProduct({ stock: 4 });
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(pendingCustomer.token))
      .send({ productId: pendingProduct.id, quantity: 1 })
      .expect(201);
    const pendingCheckout = await submitCheckout(
      pendingCustomer.token,
      'pending-payment-key',
    ).expect(201);

    const db = database();
    paymentResolution = 'PENDING';
    const pending = await request(app.getHttpServer())
      .post(
        `/api/v1/payments/${responseBody<CheckoutContract>(pendingCheckout).payment.transactionReference}/verify`,
      )
      .set(auth(pendingCustomer.token))
      .expect(201);
    expect(responseBody<PaymentVerificationContract>(pending)).toMatchObject({
      orderStatus: 'PENDING_PAYMENT',
      payment: { status: 'PENDING' },
    });
    expect(
      (await db.product.findUniqueOrThrow({ where: { id: pendingProduct.id } }))
        .stock,
    ).toBe(3);
    const pendingCart = await request(app.getHttpServer())
      .get('/api/v1/cart')
      .set(auth(pendingCustomer.token))
      .expect(200);
    expect(responseBody<CartContract>(pendingCart).items).toHaveLength(1);

    const failedCustomer = await createCustomer();
    const failedProduct = await createProduct({ stock: 4 });
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(failedCustomer.token))
      .send({ productId: failedProduct.id, quantity: 1 })
      .expect(201);
    const failedCheckout = await submitCheckout(
      failedCustomer.token,
      'failed-payment-key',
    ).expect(201);
    paymentResolution = 'FAILED';
    const reference =
      responseBody<CheckoutContract>(failedCheckout).payment
        .transactionReference;
    const failed = await request(app.getHttpServer())
      .post(`/api/v1/payments/${reference}/verify`)
      .set(auth(failedCustomer.token))
      .expect(201);
    expect(responseBody<PaymentVerificationContract>(failed)).toMatchObject({
      orderStatus: 'CANCELLED',
      payment: { status: 'FAILED' },
    });
    const repeated = await request(app.getHttpServer())
      .post(`/api/v1/payments/${reference}/verify`)
      .set(auth(failedCustomer.token))
      .expect(201);
    expect(
      responseBody<PaymentVerificationContract>(repeated).orderStatus,
    ).toBe('CANCELLED');
    expect(
      (await db.product.findUniqueOrThrow({ where: { id: failedProduct.id } }))
        .stock,
    ).toBe(4);
  });

  it('does not oversell when two customers check out the last unit concurrently', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    const firstCustomer = await createCustomer();
    const secondCustomer = await createCustomer();
    const product = await createProduct({ stock: 1 });
    for (const customer of [firstCustomer, secondCustomer]) {
      await request(app.getHttpServer())
        .post('/api/v1/cart/items')
        .set(auth(customer.token))
        .send({ productId: product.id, quantity: 1 })
        .expect(201);
    }

    const results = await Promise.all([
      submitCheckout(firstCustomer.token, 'concurrent-checkout-first'),
      submitCheckout(secondCustomer.token, 'concurrent-checkout-second'),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);

    const db = database();
    expect(
      (await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock,
    ).toBe(0);
    expect(
      await db.order.count({
        where: { userId: { in: [firstCustomer.id, secondCustomer.id] } },
      }),
    ).toBe(1);
  });

  it('rolls back earlier stock reservations if a later product is unavailable', async () => {
    if (!app) throw new Error('The e2e application was not initialized.');
    const customer = await createCustomer();
    const firstProduct = await createProduct({ stock: 8 });
    const unavailableProduct = await createProduct({ stock: 8 });
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(customer.token))
      .send({ productId: firstProduct.id, quantity: 1 })
      .expect(201);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(auth(customer.token))
      .send({ productId: unavailableProduct.id, quantity: 1 })
      .expect(201);

    const db = database();
    await db.product.update({
      where: { id: unavailableProduct.id },
      data: { stock: 0 },
    });
    await submitCheckout(customer.token, 'rollback-checkout-key').expect(409);

    expect(
      (await db.product.findUniqueOrThrow({ where: { id: firstProduct.id } }))
        .stock,
    ).toBe(8);
    expect(
      (
        await db.product.findUniqueOrThrow({
          where: { id: unavailableProduct.id },
        })
      ).stock,
    ).toBe(0);
    expect(await db.order.count({ where: { userId: customer.id } })).toBe(0);
    expect(
      await db.paymentTransaction.count({
        where: { order: { userId: customer.id } },
      }),
    ).toBe(0);
  });
});
