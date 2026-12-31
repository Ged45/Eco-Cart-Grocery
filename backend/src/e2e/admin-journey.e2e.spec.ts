/**
 * Admin journey E2E test.
 *
 * Exercises the complete admin flow:
 *   Login → Create product → View products → Adjust stock →
 *   View all orders → Update order status → View reports →
 *   Export PDF/Excel → Process outbox → View notifications → User management.
 *
 * Uses the real NestJS app and real PostgreSQL database (integration mode).
 * Throwaway users, products, and orders are cleaned up in afterAll.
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

let adminToken: string;
let adminId: string;
let customerId: string;
let customerToken: string;
let orderId: string;
let productId: string;
let categoryId: string;
let startedAt: Date;

const SHIPPING = {
  fullName: 'Admin Test Buyer',
  email: 'admin-test-buyer@example.invalid',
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

  // Get an existing category for product creation
  const category = await prisma.category.findFirst();
  if (!category) throw new Error('No categories in seed data');
  categoryId = category.id;

  // Create admin user with known password
  const adminEmail = `e2e-admin-${Date.now()}@example.invalid`;
  const adminHash = await bcrypt.hash('AdminPass123', 12);
  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      fullName: 'E2E Admin',
      role: 'ADMIN',
      emailVerified: true,
      emailVerifiedAt: new Date(),
      passwordHash: adminHash,
    },
  });
  adminId = admin.id;

  const adminLogin = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email: adminEmail, password: 'AdminPass123' })
    .expect(200);
  adminToken = adminLogin.body.accessToken;

  // Register a customer for order creation
  const customerEmail = `e2e-cust-${Date.now()}@example.invalid`;
  const custRes = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send({
      email: customerEmail,
      password: 'StrongPass123',
      fullName: 'E2E Customer',
    })
    .expect(201);
  customerId = custRes.body.user.id;

  // Verify the customer's email with the token from the Brevo verification email.
  const verificationEmail = sentEmails.find(
    (m) => m.to === customerEmail && /verify/i.test(m.subject),
  );
  if (!verificationEmail) {
    throw new Error('Verification email was not sent for the new customer.');
  }
  const rawToken = decodeURIComponent(
    verificationEmail.htmlContent.match(/verify-email\?token=([^"&\s<]+)/)![1],
  );
  const verifyRes = await request(app.getHttpServer())
    .post('/api/v1/auth/verify-email')
    .send({ token: rawToken })
    .expect(200);
  customerToken = verifyRes.body.accessToken;
}, 60_000);

afterAll(async () => {
  if (prisma) {
    if (orderId) {
      await prisma.order
        .deleteMany({ where: { id: orderId } })
        .catch(() => null);
    }
    if (productId) {
      await prisma.product
        .deleteMany({ where: { id: productId } })
        .catch(() => null);
    }
    if (customerId) {
      await prisma.order
        .deleteMany({ where: { userId: customerId } })
        .catch(() => null);
      await prisma.cartItem
        .deleteMany({ where: { cart: { userId: customerId } } })
        .catch(() => null);
      await prisma.cart
        .deleteMany({ where: { userId: customerId } })
        .catch(() => null);
      await prisma.user
        .deleteMany({ where: { id: customerId } })
        .catch(() => null);
    }
    if (adminId) {
      await prisma.user
        .deleteMany({ where: { id: adminId } })
        .catch(() => null);
    }
    await prisma.outboxEvent
      .deleteMany({ where: { createdAt: { gte: startedAt } } })
      .catch(() => null);
    await prisma.notification
      .deleteMany({ where: { createdAt: { gte: startedAt } } })
      .catch(() => null);
  }
  if (app) await app.close();
}, 60_000);

describe('E2E Admin Journey', () => {
  // ── Step 1: Admin login ───────────────────────────────────────────────────

  it('Step 1: admin logs in and receives JWT', async () => {
    expect(adminToken).toEqual(expect.any(String));
    expect(adminToken.length).toBeGreaterThan(10);
  });

  it('Step 1b: admin profile is accessible', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.role).toBe('ADMIN');
  });

  // ── Step 2: Product management ─────────────────────────────────────────────

  it('Step 2: admin creates a new product', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'E2E Test Product',
        slug: `e2e-test-product-${Date.now()}`,
        categoryId,
        unit: 'each',
        priceCents: 299,
        stock: 50,
      })
      .expect(201);

    expect(res.body.name).toBe('E2E Test Product');
    expect(res.body.priceCents).toBe(299);
    productId = res.body.id;
  });

  it('Step 2b: admin lists products', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/products')
      .expect(200);

    expect(res.status).toBe(200);
  });

  it('Step 2c: admin adjusts product stock', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}/stock`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ delta: 10 })
      .expect(200);

    expect(res.body.stock).toBe(60);
  });

  // ── Step 3: Create an order as customer ────────────────────────────────────

  it('Step 3: customer creates an order (for admin to manage)', async () => {
    // Get a product to order
    const prod = await prisma.product.findUniqueOrThrow({
      where: { legacyId: '1' },
    });

    // Add to cart
    await request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prod.id, quantity: 1 })
      .expect(201);

    // Checkout
    const checkoutRes = await request(app.getHttpServer())
      .post('/api/v1/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', `admin-e2e-checkout-${Date.now()}`)
      .send({
        shippingAddress: SHIPPING,
        payment: {
          provider: 'chapa',
          currency: 'USD',
          customer: {
            email: 'admin-test-buyer@example.invalid',
            firstName: 'Admin',
            lastName: 'Test',
            phoneNumber: '+15550000',
          },
        },
      })
      .expect(201);

    orderId = checkoutRes.body.id;

    // Pay
    const payRef = checkoutRes.body.payment.transactionReference;
    await request(app.getHttpServer())
      .post(`/api/v1/payments/${payRef}/verify?scenario=success`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(201);
  });

  // ── Step 4: Admin order management ─────────────────────────────────────────

  it('Step 4: admin lists all orders', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(typeof res.body.total).toBe('number');
    expect(Array.isArray(res.body.orders)).toBe(true);
  });

  it('Step 4b: admin gets order detail', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/admin/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.id).toBe(orderId);
    expect(res.body.userId).toBe(customerId);
  });

  it('Step 4c: admin updates order status to PROCESSING', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PROCESSING' })
      .expect(200);

    expect(res.body.status).toBe('PROCESSING');
  });

  it('Step 4d: admin updates order status to SHIPPED', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SHIPPED' })
      .expect(200);

    expect(res.body.status).toBe('SHIPPED');
  });

  it('Step 4e: admin views order status history', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/admin/orders/${orderId}/status-history`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
  });

  // ── Step 5: Reports ────────────────────────────────────────────────────────

  it('Step 5: admin views sales summary report', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/reports/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(typeof res.body.totalRevenueCents).toBe('number');
    expect(typeof res.body.totalOrders).toBe('number');
  });

  it('Step 5b: admin views sales by product', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/reports/sales-by-product')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.status).toBe(200);
  });

  it('Step 5c: admin views payment report', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/reports/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.status).toBe(200);
  });

  it('Step 5d: admin exports PDF report', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/reports/export/pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(res.headers['content-type']).toContain('application/pdf');
  });

  it('Step 5e: admin exports Excel report', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/reports/export/excel')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(res.headers['content-type']).toContain('spreadsheetml');
  });

  // ── Step 6: Notifications ──────────────────────────────────────────────────

  it('Step 6: admin processes outbox events', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/process-outbox')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    expect(res.body.ok).toBe(true);
  });

  it('Step 6b: admin views notification history', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/notifications')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(Array.isArray(res.body.notifications)).toBe(true);
  });

  // ── Step 7: User management ────────────────────────────────────────────────

  it('Step 7: admin lists users', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
  });

  it('Step 7a: a customer cannot delete users', async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/users/${customerId}`)
      .expect(401);

    const stillThere = await prisma.user.findUnique({ where: { id: customerId } });
    expect(stillThere).not.toBeNull();
  });

  it('Step 7b: admin cannot delete their own account', async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);

    const stillThere = await prisma.user.findUnique({ where: { id: adminId } });
    expect(stillThere).not.toBeNull();
  });

  it('Step 7c: admin deletes the customer with orders and payments cleanly', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/admin/users/${customerId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body).toEqual({ ok: true, id: customerId });

    expect(
      await prisma.user.findUnique({ where: { id: customerId } }),
    ).toBeNull();
    expect(await prisma.order.count({ where: { userId: customerId } })).toBe(0);
    expect(await prisma.cart.count({ where: { userId: customerId } })).toBe(0);
    expect(
      await prisma.paymentTransaction.count({ where: { orderId } }),
    ).toBe(0);
    expect(
      await prisma.orderStatusHistory.count({ where: { orderId } }),
    ).toBe(0);
    orderId = '';
    customerId = '';
  });

  it('Step 7d: deleting a missing user returns 404', async () => {
    await request(app.getHttpServer())
      .delete('/api/v1/admin/users/00000000-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });

  // ── Step 8: Delete test product ────────────────────────────────────────────

  it('Step 8: admin deletes the test product', async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });
});
