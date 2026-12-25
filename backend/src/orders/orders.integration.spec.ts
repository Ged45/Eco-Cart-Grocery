/**
 * Orders integration tests.
 *
 * These tests build the full NestJS application and hit the HTTP layer with
 * supertest, making real Prisma calls against the Neon development database.
 * Every test run creates its own throwaway users and orders, then removes them
 * in the afterAll hook so the shared dev database is never dirtied.
 *
 * Run with: npm test -- --testPathPattern orders.integration
 */

import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';

// ── Bootstrap ────────────────────────────────────────────────────────────────

let app: INestApplication;
let prisma: PrismaService;

// Throwaway ids created during setup — all wiped in afterAll.
let customerId: string;
let adminId: string;
let orderId: string;
let startedAt: Date;

// Seed products are resolved by legacyId in beforeAll so the test works on
// any database created by the current seed script.
let P1 = ''; // Organic Bananas   99 ¢
let P11 = ''; // Bell Peppers      $1.29

const SHIPPING = {
  fullName: 'Integration Buyer',
  email: 'integration@example.invalid',
  phone: '+15550000',
  addressLine: '1 Test Lane',
  city: 'Test City',
  state: 'CA',
  zip: '90001',
};

beforeAll(async () => {
  const module: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  app = module.createNestApplication();
  app.setGlobalPrefix('api/v1');
  await app.init();

  prisma = app.get(PrismaService);
  startedAt = new Date();

  const banana = await prisma.product.findUniqueOrThrow({
    where: { legacyId: '1' },
  });
  const peppers = await prisma.product.findUniqueOrThrow({
    where: { legacyId: '11' },
  });
  P1 = banana.id;
  P11 = peppers.id;

  // Create throwaway customer and admin users directly in Prisma.
  const customer = await prisma.user.create({
    data: {
      email: `int-customer-${Date.now()}@example.invalid`,
      fullName: 'Integration Customer',
      role: 'CUSTOMER',
      passwordHash: '',
    },
  });
  customerId = customer.id;

  const admin = await prisma.user.create({
    data: {
      email: `int-admin-${Date.now()}@example.invalid`,
      fullName: 'Integration Admin',
      role: 'ADMIN',
      passwordHash: '',
    },
  });
  adminId = admin.id;
}, 60_000);

afterAll(async () => {
  // Remove all orders, then users, then outbox events created during this run.
  await prisma.order
    .deleteMany({ where: { userId: { in: [customerId, adminId] } } })
    .catch(() => null);
  await prisma.user
    .deleteMany({ where: { id: { in: [customerId, adminId] } } })
    .catch(() => null);
  await prisma.outboxEvent
    .deleteMany({ where: { createdAt: { gte: startedAt } } })
    .catch(() => null);

  await app.close();
}, 60_000);

// ── auth/sync ─────────────────────────────────────────────────────────────────

describe('POST /auth/sync', () => {
  it('creates a user row and returns ok:true', async () => {
    const id = customerId;
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/sync')
      .send({ id, email: 'sync-test@example.invalid', fullName: 'Sync Test' })
      .expect(201);

    expect(res.body.ok).toBe(true);
    expect(res.body.user.id).toBe(id);
  });

  it('is safe to replay (upsert behaviour)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/sync')
      .send({ id: customerId, email: 'sync-test@example.invalid', fullName: 'Updated Name' })
      .expect(201);

    expect(res.body.ok).toBe(true);
  });

  it('returns ok:false when id or email is missing', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/sync')
      .send({ fullName: 'No ID' })
      .expect(201);

    expect(res.body.ok).toBe(false);
  });
});

// ── POST /orders ──────────────────────────────────────────────────────────────

describe('POST /orders', () => {
  it('returns 401 when x-user-id header is missing', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .send({})
      .expect(401);
  });

  it('returns 400 when Idempotency-Key header is missing', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('x-user-id', customerId)
      .send({ items: [{ productId: P1, quantity: 1 }], shippingAddress: SHIPPING })
      .expect(400);
  });

  it('returns 400 when items array is empty', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('x-user-id', customerId)
      .set('Idempotency-Key', 'int-bad-items')
      .send({ items: [], shippingAddress: SHIPPING })
      .expect(400);
  });

  it('creates a PENDING_PAYMENT order and returns all required fields', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('x-user-id', customerId)
      .set('Idempotency-Key', `int-create-${Date.now()}`)
      .send({
        items: [
          { productId: P1,  quantity: 1 },
          { productId: P11, quantity: 2 },
        ],
        shippingAddress: SHIPPING,
      })
      .expect(201);

    const o = res.body;
    orderId = o.id;

    expect(o.status).toBe('PENDING_PAYMENT');
    expect(o.currency).toBe('USD');
    expect(o.subtotalCents).toBe(99 + 129 * 2); // 99 + 258 = 357
    expect(o.shippingCents).toBe(599); // subtotal < 5000
    expect(o.taxCents).toBe(Math.round(357 * 0.08)); // 29
    expect(o.totalCents).toBe(357 + 599 + 29); // 985
    expect(Array.isArray(o.items)).toBe(true);
    expect(o.items).toHaveLength(2);
    expect(o.reservationExpiresAt).toBeTruthy();
    // Internal fields must NOT be present
    expect(o).not.toHaveProperty('idempotencyKey');
    expect(o).not.toHaveProperty('requestHash');
    expect(o).not.toHaveProperty('stockReleasedAt');
  }, 30_000);

  it('replays the same order on duplicate key + same payload', async () => {
    const ikey = `int-replay-${Date.now()}`;
    const payload = {
      items: [{ productId: P1, quantity: 1 }],
      shippingAddress: SHIPPING,
    };

    const first = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('x-user-id', customerId)
      .set('Idempotency-Key', ikey)
      .send(payload)
      .expect(201);

    const second = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('x-user-id', customerId)
      .set('Idempotency-Key', ikey)
      .send(payload)
      .expect(201);

    expect(second.body.id).toBe(first.body.id);
  }, 30_000);

  it('returns 409 when the same key is reused with a different payload', async () => {
    const ikey = `int-mismatch-${Date.now()}`;
    const payload = {
      items: [{ productId: P1, quantity: 1 }],
      shippingAddress: SHIPPING,
    };
    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('x-user-id', customerId)
      .set('Idempotency-Key', ikey)
      .send(payload)
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('x-user-id', customerId)
      .set('Idempotency-Key', ikey)
      .send({ ...payload, items: [{ productId: P1, quantity: 99 }] })
      .expect(409);
  }, 30_000);
});

// ── GET /orders ───────────────────────────────────────────────────────────────

describe('GET /orders', () => {
  it('returns 401 when x-user-id is missing', async () => {
    await request(app.getHttpServer()).get('/api/v1/orders').expect(401);
  });

  it('returns paginated order list with total', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/orders')
      .set('x-user-id', customerId)
      .expect(200);

    expect(typeof res.body.total).toBe('number');
    expect(Array.isArray(res.body.orders)).toBe(true);
  }, 30_000);

  it('filters by status', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/orders?status=PENDING_PAYMENT')
      .set('x-user-id', customerId)
      .expect(200);

    for (const o of res.body.orders) {
      expect(o.status).toBe('PENDING_PAYMENT');
    }
  }, 30_000);

  it('respects limit and offset', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/orders?limit=1&offset=0')
      .set('x-user-id', customerId)
      .expect(200);

    expect(res.body.orders.length).toBeLessThanOrEqual(1);
  }, 30_000);

  it('returns 400 for invalid limit', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/orders?limit=0')
      .set('x-user-id', customerId)
      .expect(400);
  });

  it('returns 400 for unknown status value', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/orders?status=BOGUS')
      .set('x-user-id', customerId)
      .expect(400);
  });

  it('never leaks idempotencyKey in list response', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/orders')
      .set('x-user-id', customerId)
      .expect(200);

    for (const o of res.body.orders) {
      expect(o).not.toHaveProperty('idempotencyKey');
      expect(o).not.toHaveProperty('requestHash');
    }
  }, 30_000);
});

// ── GET /orders/:id ───────────────────────────────────────────────────────────

describe('GET /orders/:id', () => {
  it('returns 401 when x-user-id is missing', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .expect(401);
  });

  it('returns full order detail for the owner', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set('x-user-id', customerId)
      .expect(200);

    const o = res.body;
    expect(o.id).toBe(orderId);
    expect(Array.isArray(o.items)).toBe(true);
    expect(Array.isArray(o.payments)).toBe(true);
    expect(o).toHaveProperty('shippingAddress');
    expect(o).not.toHaveProperty('idempotencyKey');
    expect(o).not.toHaveProperty('requestHash');
  }, 30_000);

  it('returns 404 when accessed by a different user', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set('x-user-id', adminId) // different user
      .expect(404);
  }, 30_000);

  it('returns 400 for a non-UUID order id', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/orders/not-a-uuid')
      .set('x-user-id', customerId)
      .expect(400);
  });
});

// ── POST /orders/:id/cancel ───────────────────────────────────────────────────

describe('POST /orders/:id/cancel', () => {
  let cancelOrderId: string;

  beforeAll(async () => {
    // Create a fresh order to cancel so the main orderId stays intact.
    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('x-user-id', customerId)
      .set('Idempotency-Key', `int-cancel-${Date.now()}`)
      .send({
        items: [{ productId: P1, quantity: 1 }],
        shippingAddress: SHIPPING,
      })
      .expect(201);
    cancelOrderId = res.body.id;
  }, 30_000);

  it('returns 401 when x-user-id is missing', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${cancelOrderId}/cancel`)
      .expect(401);
  });

  it('returns 404 when a different user tries to cancel', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${cancelOrderId}/cancel`)
      .set('x-user-id', adminId)
      .expect(404);
  }, 30_000);

  it('cancels the order and returns CANCELLED status', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/orders/${cancelOrderId}/cancel`)
      .set('x-user-id', customerId)
      .expect(201);

    expect(res.body.status).toBe('CANCELLED');
    expect(res.body).not.toHaveProperty('stockReleasedAt');
  }, 30_000);

  it('returns 409 when attempting to cancel an already-cancelled order', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${cancelOrderId}/cancel`)
      .set('x-user-id', customerId)
      .expect(409);
  }, 30_000);
});

// ── PATCH /orders/:id/status ──────────────────────────────────────────────────

describe('PATCH /orders/:id/status', () => {
  it('returns 401 when x-admin-id is missing', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/status`)
      .send({ status: 'PROCESSING' })
      .expect(401);
  });

  it('returns 400 for an invalid status value', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('x-admin-id', adminId)
      .send({ status: 'BOGUS' })
      .expect(400);
  });

  it('returns 409 when transition is not allowed (PENDING_PAYMENT → SHIPPED)', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('x-admin-id', adminId)
      .send({ status: 'SHIPPED' })
      .expect(409);
  }, 30_000);

  it('returns 409 when setting status back to CONFIRMED via PATCH', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('x-admin-id', adminId)
      .send({ status: 'CONFIRMED' })
      .expect(409);
  }, 30_000);

  it('cancels a PENDING_PAYMENT order as admin and response excludes internal fields', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('x-admin-id', adminId)
      .send({ status: 'CANCELLED' })
      .expect(200);

    expect(res.body.status).toBe('CANCELLED');
    expect(res.body).not.toHaveProperty('idempotencyKey');
    expect(res.body).not.toHaveProperty('stockReleasedAt');
  }, 30_000);
});

// ── POST /orders/expire-pending ───────────────────────────────────────────────

describe('POST /orders/expire-pending', () => {
  it('returns 401 when x-admin-id is missing', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/orders/expire-pending')
      .expect(401);
  });

  it('runs the sweep and returns expired count', async () => {
    // Backdating is not done here — just verify the endpoint responds correctly
    // when there is nothing to expire.
    const res = await request(app.getHttpServer())
      .post('/api/v1/orders/expire-pending')
      .set('x-admin-id', adminId)
      .expect(201);

    expect(typeof res.body.expired).toBe('number');
    expect(Array.isArray(res.body.orderIds)).toBe(true);
  }, 30_000);

  it('expires a stale PENDING_PAYMENT order and restores stock', async () => {
    // Create a fresh order then backdate its reservation.
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('x-user-id', customerId)
      .set('Idempotency-Key', `int-expire-${Date.now()}`)
      .send({
        items: [{ productId: P1, quantity: 1 }],
        shippingAddress: SHIPPING,
      })
      .expect(201);

    const expireId = createRes.body.id;

    await prisma.order.update({
      where: { id: expireId },
      data: { reservationExpiresAt: new Date(Date.now() - 60_000) },
    });

    const stockBefore = (await prisma.product.findUnique({ where: { id: P1 } }))!.stock;

    const sweepRes = await request(app.getHttpServer())
      .post('/api/v1/orders/expire-pending')
      .set('x-admin-id', adminId)
      .expect(201);

    expect(sweepRes.body.orderIds).toContain(expireId);

    const stockAfter = (await prisma.product.findUnique({ where: { id: P1 } }))!.stock;
    expect(stockAfter).toBe(stockBefore + 1);

    // Second sweep is idempotent — does not expire again
    const sweep2 = await request(app.getHttpServer())
      .post('/api/v1/orders/expire-pending')
      .set('x-admin-id', adminId)
      .expect(201);

    expect(sweep2.body.orderIds).not.toContain(expireId);
  }, 60_000);
});

// ── GET /admin/orders ─────────────────────────────────────────────────────────

describe('GET /admin/orders', () => {
  it('returns 401 when x-admin-id is missing', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/orders').expect(401);
  });

  it('returns 401 for a non-UUID x-admin-id', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .set('x-admin-id', 'not-a-uuid')
      .expect(401);
  });

  it('returns all orders with userId in each summary', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .set('x-admin-id', adminId)
      .expect(200);

    expect(typeof res.body.total).toBe('number');
    expect(Array.isArray(res.body.orders)).toBe(true);
    for (const o of res.body.orders) {
      expect(typeof o.userId).toBe('string');
    }
  }, 30_000);

  it('filters by status correctly', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/orders?status=CANCELLED')
      .set('x-admin-id', adminId)
      .expect(200);

    for (const o of res.body.orders) {
      expect(o.status).toBe('CANCELLED');
    }
  }, 30_000);

  it('respects limit pagination', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/orders?limit=2&offset=0')
      .set('x-admin-id', adminId)
      .expect(200);

    expect(res.body.orders.length).toBeLessThanOrEqual(2);
  }, 30_000);

  it('returns 400 for invalid limit', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/orders?limit=0')
      .set('x-admin-id', adminId)
      .expect(400);
  });
});

// ── GET /admin/orders/:id ─────────────────────────────────────────────────────

describe('GET /admin/orders/:id', () => {
  it('returns 401 when x-admin-id is missing', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/admin/orders/${orderId}`)
      .expect(401);
  });

  it('returns 400 for a non-UUID id', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/orders/not-a-uuid')
      .set('x-admin-id', adminId)
      .expect(400);
  });

  it('returns full detail including userId without leaking internal fields', async () => {
    // The main orderId was cancelled in the PATCH tests — query another one.
    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/orders?limit=1')
      .set('x-admin-id', adminId)
      .expect(200);

    if (list.body.orders.length === 0) {
      return; // no orders to check
    }
    const id = list.body.orders[0].id;

    const res = await request(app.getHttpServer())
      .get(`/api/v1/admin/orders/${id}`)
      .set('x-admin-id', adminId)
      .expect(200);

    const o = res.body;
    expect(typeof o.userId).toBe('string');
    expect(Array.isArray(o.items)).toBe(true);
    expect(Array.isArray(o.payments)).toBe(true);
    expect(o).not.toHaveProperty('idempotencyKey');
    expect(o).not.toHaveProperty('requestHash');
    expect(o).not.toHaveProperty('stockReleasedAt');
  }, 30_000);
});
