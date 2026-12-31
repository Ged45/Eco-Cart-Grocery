/**
 * Customer journey E2E test.
 *
 * Exercises the complete customer flow:
 *   Register → Login → Browse products → Add to cart → Get quote →
 *   Checkout → Pay (success) → Process outbox → Notifications → Track order.
 *
 * Uses the real NestJS app and real PostgreSQL database (integration mode).
 * Throwaway users and orders are cleaned up in afterAll.
 *
 * Run with: npm run test:integration
 */

import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../app.module';
import { configureApp } from '../main';
import { BrevoEmailService } from '../notifications/brevo-email.service';
import { PrismaService } from '../prisma/prisma.service';

const sentEmails: Array<{ to: string; subject: string; htmlContent: string }> = [];

let app: INestApplication;
let prisma: PrismaService;

let customerToken: string;
let customerId: string;
let adminId: string;
let adminToken: string;
let productLegacyId = '1'; // Organic Bananas
let productId: string;
let orderId: string;
let paymentRef: string;
let verificationLink = '';
let startedAt: Date;

const CHECKOUT_SHIPPING = {
  fullName: 'E2E Customer',
  email: 'e2e-customer@example.invalid',
  phone: '+15550000',
  address: '1 Test Lane',
  city: 'Test City',
  region: 'CA',
  postalCode: '90001',
  country: 'US',
};

beforeAll(async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'e2e-test-secret';
  process.env.NODE_ENV = 'test';

  const module: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  app = module.createNestApplication();
  configureApp(app);
  await app.init();

  prisma = app.get(PrismaService);
  startedAt = new Date();

  jest
    .spyOn(app.get(BrevoEmailService), 'sendEmail')
    .mockImplementation(async (payload) => {
      sentEmails.push(payload);
    });

  const product = await prisma.product.findUniqueOrThrow({
    where: { legacyId: productLegacyId },
  });
  productId = product.id;

  // Create an admin user for outbox processing with a known password
  const adminEmail = `e2e-admin-${Date.now()}@example.invalid`;
  const hash = await bcrypt.hash('AdminPass123', 12);
  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      fullName: 'E2E Admin',
      role: 'ADMIN',
      emailVerified: true,
      emailVerifiedAt: new Date(),
      passwordHash: hash,
    },
  });
  adminId = admin.id;

  const adminLogin = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email: adminEmail, password: 'AdminPass123' })
    .expect(200);
  adminToken = adminLogin.body.accessToken;
}, 60_000);

afterAll(async () => {
  if (prisma && customerId) {
    await prisma.order
      .deleteMany({ where: { userId: customerId } })
      .catch(() => null);
    await prisma.cartItem
      .deleteMany({ where: { cart: { userId: customerId } } })
      .catch(() => null);
    await prisma.cart
      .deleteMany({ where: { userId: customerId } })
      .catch(() => null);
    await prisma.notification
      .deleteMany({ where: { userId: customerId } })
      .catch(() => null);
    await prisma.outboxEvent
      .deleteMany({ where: { createdAt: { gte: startedAt } } })
      .catch(() => null);
    await prisma.user
      .deleteMany({ where: { id: { in: [customerId, adminId] } } })
      .catch(() => null);
  }
  if (app) await app.close();
}, 60_000);

describe('E2E Customer Journey', () => {
  it('Step 1: registers a new customer account and sends a Brevo verification email', async () => {
    const email = `e2e-customer-${Date.now()}@example.invalid`;
    sentEmails.length = 0;
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'StrongPass123',
        fullName: 'E2E Customer',
        phone: '+15550000',
      })
      .expect(201);

    expect(res.body.user.email).toBe(email);
    expect(res.body.user.role).toBe('CUSTOMER');
    expect(res.body.user.emailVerified).toBe(false);
    expect(res.body.requiresEmailVerification).toBe(true);
    expect(res.body.accessToken).toBeUndefined();

    customerId = res.body.user.id;

    const verificationEmail = sentEmails.find(
      (m) => m.to === email && /verify/i.test(m.subject),
    );
    expect(verificationEmail).toBeDefined();
    verificationLink = verificationEmail!.htmlContent.match(
      /verify-email\?token=([^"&\s<]+)/,
    )![1];
  });

  it('Step 1b: verifies the email with the Brevo link token and starts the session', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token: decodeURIComponent(verificationLink) })
      .expect(200);

    expect(res.body.user.emailVerified).toBe(true);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    customerToken = res.body.accessToken;
  });

  it('Step 2: logs in with verified credentials', async () => {
    const user = await prisma.user.findUnique({ where: { id: customerId } });
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: user!.email, password: 'StrongPass123' })
      .expect(200);

    expect(loginRes.body.accessToken).toEqual(expect.any(String));
    expect(loginRes.body.user.emailVerified).toBe(true);
    customerToken = loginRes.body.accessToken;
  });

  it('Step 3: retrieves own profile via /auth/me', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(res.body.id).toBe(customerId);
    expect(res.body.role).toBe('CUSTOMER');
  });

  it('Step 4: browses and searches the product catalogue', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/products')
      .expect(200);

    expect(Array.isArray(listRes.body.items ?? listRes.body)).toBe(true);

    const searchRes = await request(app.getHttpServer())
      .get('/api/v1/products?q=Banana')
      .expect(200);

    expect(searchRes.status).toBe(200);
  });

  it('Step 4b: fetches a single product by legacyId', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/products/${productLegacyId}`)
      .expect(200);

    expect(res.body.name).toBe('Organic Bananas');
    expect(res.body.priceCents).toBe(99);
  });

  it('Step 5: adds a product to the cart', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId, quantity: 2 })
      .expect(201);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].productId).toBe(productId);
    expect(res.body.items[0].quantity).toBe(2);
  });

  it('Step 6: retrieves cart and quote', async () => {
    const cartRes = await request(app.getHttpServer())
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(cartRes.body.totalItems).toBe(2);
    expect(cartRes.body.subtotalCents).toBe(99 * 2);

    const quoteRes = await request(app.getHttpServer())
      .get('/api/v1/cart/quote')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(quoteRes.body).toBeDefined();
  });

  it('Step 7: submits checkout and creates a pending order', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', `e2e-checkout-${Date.now()}`)
      .send({
        shippingAddress: CHECKOUT_SHIPPING,
        payment: {
          provider: 'chapa',
          currency: 'USD',
          customer: {
            email: 'e2e-customer@example.invalid',
            firstName: 'E2E',
            lastName: 'Customer',
            phoneNumber: '+15550000',
          },
        },
      })
      .expect(201);

    expect(res.body.status).toBe('PENDING_PAYMENT');
    expect(res.body.totalCents).toBeGreaterThan(0);
    expect(res.body.payment).toBeDefined();
    expect(res.body.payment.transactionReference).toBeDefined();

    orderId = res.body.id;
    paymentRef = res.body.payment.transactionReference;
  });

  it('Step 8: verifies payment with success scenario', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/payments/${paymentRef}/verify?scenario=success`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(201);

    expect(res.body.orderStatus).toBe('CONFIRMED');
    expect(res.body.payment.status).toBe('SUCCEEDED');
  });

  it('Step 9: processes outbox events to create notifications', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/process-outbox')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    expect(res.body.ok).toBe(true);
  });

  it('Step 10: customer receives order notifications', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(Array.isArray(res.body.notifications)).toBe(true);
    expect(res.body.notifications.length).toBeGreaterThanOrEqual(1);
  });

  it('Step 11: tracks order status and history', async () => {
    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(detailRes.body.id).toBe(orderId);
    expect(detailRes.body.status).toBe('CONFIRMED');
    expect(Array.isArray(detailRes.body.items)).toBe(true);
    expect(Array.isArray(detailRes.body.payments)).toBe(true);

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(listRes.body.total).toBeGreaterThanOrEqual(1);
    const found = listRes.body.orders.find(
      (o: { id: string }) => o.id === orderId,
    );
    expect(found).toBeDefined();

    const historyRes = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}/status-history`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(Array.isArray(historyRes.body)).toBe(true);
  });
});
