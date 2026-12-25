/**
 * In-process integration and contract tests for the Auth, Notification, and
 * Report components. The HTTP layer, guards, validation pipe, controllers,
 * and services are real; only Prisma is replaced with an in-memory double so
 * the suite runs on any machine without PostgreSQL.
 *
 * Run with: npx jest --config test/jest-integration.json src/integration --runInBand
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../app.module';
import { configureApp } from '../main';
import { PrismaService } from '../prisma/prisma.service';

type UserRow = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  passwordHash: string;
  role: 'CUSTOMER' | 'ADMIN';
  isActive: boolean;
  createdAt: Date;
};

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '22222222-2222-4222-8222-222222222222';

function createFakePrisma() {
  const users: UserRow[] = [];
  const notifications: Array<Record<string, unknown>> = [];
  const outbox: Array<Record<string, unknown>> = [];

  const passwordHash = bcrypt.hashSync('AdminPass123', 4);
  users.push({
    id: ADMIN_ID,
    email: 'admin@example.com',
    fullName: 'Test Admin',
    phone: null,
    passwordHash,
    role: 'ADMIN',
    isActive: true,
    createdAt: new Date(),
  });

  return {
    users,
    notifications,
    outbox,
    user: {
      findUnique: jest.fn(
        async ({ where }: { where: { id?: string; email?: string } }) =>
          users.find((u) =>
            where.id ? u.id === where.id : u.email === where.email
          ) ?? null,
      ),
      create: jest.fn(
        async ({ data }: { data: Partial<UserRow> }) => {
          const row: UserRow = {
            id: data.id ?? CUSTOMER_ID,
            email: data.email!,
            fullName: data.fullName!,
            phone: data.phone ?? null,
            passwordHash: data.passwordHash!,
            role: data.role ?? 'CUSTOMER',
            isActive: true,
            createdAt: new Date(),
          };
          users.push(row);
          return row;
        },
      ),
      update: jest.fn(),
      findMany: jest.fn(async () => users),
    },
    outboxEvent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `outbox-${outbox.length + 1}`, ...data };
        outbox.push(row);
        return row;
      }),
      findMany: jest.fn(async () => []),
    },
    notification: {
      upsert: jest.fn(async ({ create }: { create: Record<string, unknown> }) => {
        const row = {
          id: `notif-${notifications.length + 1}`,
          readAt: null,
          createdAt: new Date(),
          ...create,
        };
        notifications.push(row);
        return row;
      }),
      findMany: jest.fn(async () => notifications),
      findUnique: jest.fn(async () => null),
      count: jest.fn(async () => notifications.length),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    order: {
      count: jest.fn(async () => 2),
      findMany: jest.fn(async () => []),
    },
    orderStatusHistory: {
      create: jest.fn(async () => ({})),
      findMany: jest.fn(async () => []),
    },
    paymentTransaction: {
      aggregate: jest.fn(async () => ({
        _sum: { amountCents: 2500 },
        _count: { _all: 1 },
      })),
      groupBy: jest.fn(async () => [
        { status: 'SUCCEEDED', _count: { _all: 1 }, _sum: { amountCents: 2500 } },
      ]),
      findMany: jest.fn(async () => []),
    },
    orderItem: {
      findMany: jest.fn(async () => []),
    },
    $connect: jest.fn(async () => undefined),
    $disconnect: jest.fn(async () => undefined),
  };
}

describe('Component flow integration (Auth → Notifications → Reports)', () => {
  let app: INestApplication;
  let fakePrisma: ReturnType<typeof createFakePrisma>;
  let customerToken: string;
  let adminToken: string;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'integration-test-secret';
    process.env.NODE_ENV = 'test';
    fakePrisma = createFakePrisma();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(fakePrisma)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers a customer and rejects duplicate email', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'flow@example.com',
        password: 'StrongPass123',
        fullName: 'Flow Customer',
        phone: '+251911000000',
      })
      .expect(201);

    expect(res.body.user.email).toBe('flow@example.com');
    expect(res.body.user.role).toBe('CUSTOMER');
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    customerToken = res.body.accessToken;
    expect(fakePrisma.outbox[0]).toMatchObject({ type: 'user.registered' });

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'flow@example.com',
        password: 'StrongPass123',
        fullName: 'Duplicate',
      })
      .expect(409);
  });

  it('logs in, rejects wrong credentials, and protects profile routes', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'flow@example.com', password: 'WrongPass123' })
      .expect(401);

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'flow@example.com', password: 'StrongPass123' })
      .expect(200);
    expect(login.body.accessToken).toEqual(expect.any(String));

    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);
    expect(me.body.email).toBe('flow@example.com');
  });

  it('denies customer access to reports but allows an admin JWT', async () => {
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123' })
      .expect(200);
    adminToken = adminLogin.body.accessToken;

    await request(app.getHttpServer())
      .get('/api/v1/reports/summary')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    const summary = await request(app.getHttpServer())
      .get('/api/v1/reports/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(summary.body.totalRevenueCents).toBe(2500);
    expect(summary.body.totalOrders).toBe(2);

    const payments = await request(app.getHttpServer())
      .get('/api/v1/reports/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(payments.body.successRate).toBe(100);
  });

  it('exports a real Excel workbook and a PDF report for an admin', async () => {
    const excel = await request(app.getHttpServer())
      .get('/api/v1/reports/export/excel')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(excel.headers['content-type']).toContain('spreadsheetml');
    expect((excel.body as Buffer).subarray(0, 2).toString()).toBe('PK');

    const pdf = await request(app.getHttpServer())
      .get('/api/v1/reports/export/pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
  });

  it('lists customer notifications and marks one as read', async () => {
    fakePrisma.notifications.push({
      id: '33333333-3333-4333-8333-333333333333',
      userId: CUSTOMER_ID,
      eventId: 'event-1',
      message: 'Order #ABC placed',
      readAt: null,
      createdAt: new Date(),
    });

    const list = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(list.body.notifications).toHaveLength(1);
    expect(list.body.unread).toBe(1);

    await request(app.getHttpServer())
      .patch('/api/v1/notifications/33333333-3333-4333-8333-333333333333/read')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(fakePrisma.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: '33333333-3333-4333-8333-333333333333',
          userId: expect.any(String),
        },
      }),
    );
  });
});
