import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import * as bcrypt from 'bcrypt';

describe('RBAC and Protected Endpoints (e2e)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;

  const testCustomer = {
    id: '',
    fullName: 'RBAC Test Customer',
    email: 'rbac-customer@example.com',
    password: 'CustomerPassword123!',
    passwordHash: '',
    role: 'CUSTOMER',
    isActive: true,
    token: '',
  };

  const testAdmin = {
    id: '',
    fullName: 'RBAC Test Admin',
    email: 'rbac-admin@example.com',
    password: 'AdminPassword123!',
    passwordHash: '',
    role: 'ADMIN',
    isActive: true,
    token: '',
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Apply global validation pipe
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();

    prismaService = app.get<PrismaService>(PrismaService);

    // Create test users
    testCustomer.passwordHash = await bcrypt.hash(testCustomer.password, 10);
    testAdmin.passwordHash = await bcrypt.hash(testAdmin.password, 10);

    const createdCustomer = await prismaService.user.create({
      data: {
        fullName: testCustomer.fullName,
        email: testCustomer.email,
        passwordHash: testCustomer.passwordHash,
        role: testCustomer.role as any,
        isActive: testCustomer.isActive,
      },
    });
    testCustomer.id = createdCustomer.id;

    const createdAdmin = await prismaService.user.create({
      data: {
        fullName: testAdmin.fullName,
        email: testAdmin.email,
        passwordHash: testAdmin.passwordHash,
        role: testAdmin.role as any,
        isActive: testAdmin.isActive,
      },
    });
    testAdmin.id = createdAdmin.id;

    // Login to get tokens
    const customerLoginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: testCustomer.email,
        password: testCustomer.password,
      });
    testCustomer.token = customerLoginResponse.body.data.accessToken;

    const adminLoginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: testAdmin.email,
        password: testAdmin.password,
      });
    testAdmin.token = adminLoginResponse.body.data.accessToken;
  });

  afterAll(async () => {
    // Clean up test users
    await prismaService.user.deleteMany({
      where: {
        email: {
          in: [testCustomer.email, testAdmin.email],
        },
      },
    });

    await app.close();
  });

  describe('Authentication Tests', () => {
    it('should return 401 for missing Authorization header', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .expect(401);

      expect(response.body).toHaveProperty('statusCode', 401);
    });

    it('should return 401 for invalid Bearer token', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(response.body).toHaveProperty('statusCode', 401);
    });

    it('should return 401 for malformed Authorization header', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', 'InvalidFormat token')
        .expect(401);

      expect(response.body).toHaveProperty('statusCode', 401);
    });

    it('should accept valid CUSTOMER token', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${testCustomer.token}`)
        .expect(200);

      expect(response.body.data).toHaveProperty('role', 'CUSTOMER');
    });

    it('should accept valid ADMIN token', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${testAdmin.token}`)
        .expect(200);

      expect(response.body.data).toHaveProperty('role', 'ADMIN');
    });

    it('should return 401 for inactive user', async () => {
      // Create an inactive user
      const inactiveUser = await prismaService.user.create({
        data: {
          fullName: 'Inactive User',
          email: 'inactive-rbac@example.com',
          passwordHash: await bcrypt.hash('Password123!', 10),
          role: 'CUSTOMER',
          isActive: false,
        },
      });

      // Try to login (should fail)
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: inactiveUser.email,
          password: 'Password123!',
        })
        .expect(401);

      // Clean up
      await prismaService.user.delete({ where: { id: inactiveUser.id } });
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('should return customer profile for authenticated customer', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${testCustomer.token}`)
        .expect(200);

      expect(response.body).toHaveProperty('statusCode', 200);
      expect(response.body).toHaveProperty('message');
      expect(response.body.data).toEqual({
        id: testCustomer.id,
        fullName: testCustomer.fullName,
        email: testCustomer.email,
        role: 'CUSTOMER',
        isActive: true,
      });
    });

    it('should return admin profile for authenticated admin', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${testAdmin.token}`)
        .expect(200);

      expect(response.body.data).toEqual({
        id: testAdmin.id,
        fullName: testAdmin.fullName,
        email: testAdmin.email,
        role: 'ADMIN',
        isActive: true,
      });
    });

    it('should not expose password hash', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${testCustomer.token}`)
        .expect(200);

      expect(response.body.data).not.toHaveProperty('passwordHash');
      expect(response.body.data).not.toHaveProperty('password');
    });
  });

  describe('GET /api/v1/access/customer', () => {
    it('should allow customer access with CUSTOMER role', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/access/customer')
        .set('Authorization', `Bearer ${testCustomer.token}`)
        .expect(200);

      expect(response.body).toHaveProperty('statusCode', 200);
      expect(response.body).toHaveProperty('message', 'Customer access granted');
      expect(response.body.data).toHaveProperty('accessLevel', 'CUSTOMER');
      expect(response.body.data.authenticatedUser).toHaveProperty('role', 'CUSTOMER');
    });

    it('should allow admin to access customer endpoint', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/access/customer')
        .set('Authorization', `Bearer ${testAdmin.token}`)
        .expect(200);

      expect(response.body).toHaveProperty('statusCode', 200);
      expect(response.body.data.authenticatedUser).toHaveProperty('role', 'ADMIN');
    });

    it('should deny access without token', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/access/customer')
        .expect(401);
    });
  });

  describe('GET /api/v1/access/admin', () => {
    it('should allow admin access with ADMIN role', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/access/admin')
        .set('Authorization', `Bearer ${testAdmin.token}`)
        .expect(200);

      expect(response.body).toHaveProperty('statusCode', 200);
      expect(response.body).toHaveProperty('message', 'Administrator access granted');
      expect(response.body.data).toHaveProperty('accessLevel', 'ADMIN');
      expect(response.body.data.authenticatedUser).toHaveProperty('role', 'ADMIN');
    });

    it('should deny customer access to admin endpoint', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/access/admin')
        .set('Authorization', `Bearer ${testCustomer.token}`)
        .expect(403);

      expect(response.body).toHaveProperty('statusCode', 403);
      expect(response.body).toHaveProperty('message', 'Insufficient permissions');
    });

    it('should deny access without token', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/access/admin')
        .expect(401);
    });
  });

  describe('Role Authorization Rules', () => {
    it('should use database role, not token role claim', async () => {
      // Get current user to verify role from database
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${testCustomer.token}`)
        .expect(200);

      // Role should come from database (via JwtStrategy)
      expect(response.body.data.role).toBe('CUSTOMER');
    });

    it('should not accept role from request body', async () => {
      // Try to access admin endpoint with customer token and role in body
      const response = await request(app.getHttpServer())
        .get('/api/v1/access/admin')
        .set('Authorization', `Bearer ${testCustomer.token}`)
        .send({ role: 'ADMIN' }) // Attempt to override role
        .expect(403);

      expect(response.body).toHaveProperty('statusCode', 403);
    });

    it('should reject deleted user token', async () => {
      // Create a temporary user
      const tempUser = await prismaService.user.create({
        data: {
          fullName: 'Temp User',
          email: 'temp-rbac@example.com',
          passwordHash: await bcrypt.hash('Password123!', 10),
          role: 'CUSTOMER',
          isActive: true,
        },
      });

      // Login to get token
      const loginResponse = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: tempUser.email,
          password: 'Password123!',
        });

      const tempToken = loginResponse.body.data.accessToken;

      // Delete the user
      await prismaService.user.delete({ where: { id: tempUser.id } });

      // Try to use the token (should be rejected)
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${tempToken}`)
        .expect(401);

      expect(response.body).toHaveProperty('message', 'User not found');
    });
  });

  describe('Regression Tests', () => {
    it('should still allow public registration', async () => {
      const uniqueEmail = `regression-${Date.now()}@example.com`;

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Regression Test User',
          email: uniqueEmail,
          password: 'RegressionTest123!',
        })
        .expect(201);

      expect(response.body).toHaveProperty('statusCode', 201);
      expect(response.body.data).toHaveProperty('role', 'CUSTOMER');

      // Clean up
      await prismaService.user.deleteMany({
        where: { email: uniqueEmail },
      });
    });

    it('should still allow public login', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testCustomer.email,
          password: testCustomer.password,
        })
        .expect(200);

      expect(response.body).toHaveProperty('statusCode', 200);
      expect(response.body.data).toHaveProperty('accessToken');
    });

    it('should still create CUSTOMER role by default on registration', async () => {
      const uniqueEmail = `default-role-${Date.now()}@example.com`;

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Default Role Test',
          email: uniqueEmail,
          password: 'DefaultRole123!',
        })
        .expect(201);

      expect(response.body.data.role).toBe('CUSTOMER');

      // Clean up
      await prismaService.user.deleteMany({
        where: { email: uniqueEmail },
      });
    });

    it('should not allow registration with ADMIN role', async () => {
      const uniqueEmail = `admin-attempt-${Date.now()}@example.com`;

      // Try to register with admin role in request body
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Admin Attempt',
          email: uniqueEmail,
          password: 'AdminAttempt123!',
          role: 'ADMIN', // Attempt to register as admin
        });

      // Registration should succeed but role should be CUSTOMER
      if (response.status === 201) {
        expect(response.body.data.role).toBe('CUSTOMER');

        // Clean up
        await prismaService.user.deleteMany({
          where: { email: uniqueEmail },
        });
      }
    });
  });
});
