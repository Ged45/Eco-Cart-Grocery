import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AllExceptionsFilter } from '../src/common/filters/http-exception.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import * as bcrypt from 'bcrypt';

describe('Auth Registration (e2e)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prismaService = app.get<PrismaService>(PrismaService);

    // Apply same configuration as main.ts
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());

    await app.init();
  });

  afterAll(async () => {
    // Clean up test users (optional, based on test database setup)
    await app.close();
  });

  describe('POST /api/v1/auth/register', () => {
    const validRegistrationData = {
      fullName: 'Integration Test User',
      email: `test-${Date.now()}@example.com`,
      password: 'SecurePassword123!',
    };

    it('should register a new user successfully (201)', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(validRegistrationData)
        .expect(201)
        .expect((res) => {
          expect(res.body).toHaveProperty('statusCode', 201);
          expect(res.body).toHaveProperty('message');
          expect(res.body).toHaveProperty('data');
          expect(res.body).toHaveProperty('timestamp');

          const user = res.body.data;
          expect(user).toHaveProperty('id');
          expect(user).toHaveProperty('fullName', validRegistrationData.fullName);
          expect(user).toHaveProperty('email', validRegistrationData.email);
          expect(user).toHaveProperty('role', 'CUSTOMER');
          expect(user).toHaveProperty('isActive', true);
          expect(user).toHaveProperty('createdAt');

          // Should NOT contain sensitive fields
          expect(user).not.toHaveProperty('password');
          expect(user).not.toHaveProperty('passwordHash');
        });
    });

    it('should return 400 for missing fullName', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'test@example.com',
          password: 'SecurePassword123!',
        })
        .expect(400)
        .expect((res) => {
          expect(res.body).toHaveProperty('statusCode', 400);
          expect(res.body).toHaveProperty('message');
          expect(Array.isArray(res.body.message) || typeof res.body.message === 'string').toBe(true);
        });
    });

    it('should return 400 for missing email', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          password: 'SecurePassword123!',
        })
        .expect(400);
    });

    it('should return 400 for invalid email format', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: 'invalid-email',
          password: 'SecurePassword123!',
        })
        .expect(400)
        .expect((res) => {
          expect(res.body.message).toContain('email');
        });
    });

    it('should return 400 for missing password', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: 'test@example.com',
        })
        .expect(400);
    });

    it('should return 400 for empty fullName', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: '',
          email: 'test@example.com',
          password: 'SecurePassword123!',
        })
        .expect(400);
    });

    it('should return 400 for password shorter than 8 characters', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: 'test@example.com',
          password: 'Short1!',
        })
        .expect(400)
        .expect((res) => {
          expect(res.body.message).toContain('8 characters');
        });
    });

    it('should return 400 for password without uppercase letter', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: 'test@example.com',
          password: 'lowercase123!',
        })
        .expect(400)
        .expect((res) => {
          expect(res.body.message).toContain('uppercase');
        });
    });

    it('should return 400 for password without lowercase letter', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: 'test@example.com',
          password: 'UPPERCASE123!',
        })
        .expect(400);
    });

    it('should return 400 for password without number', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: 'test@example.com',
          password: 'NoNumbers!',
        })
        .expect(400);
    });

    it('should return 400 for password without special character', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: 'test@example.com',
          password: 'NoSpecial123',
        })
        .expect(400);
    });

    it('should return 409 for duplicate email', async () => {
      const duplicateEmail = `duplicate-${Date.now()}@example.com`;

      // First registration
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'First User',
          email: duplicateEmail,
          password: 'SecurePassword123!',
        })
        .expect(201);

      // Second registration with same email
      return request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Second User',
          email: duplicateEmail,
          password: 'DifferentPassword456!',
        })
        .expect(409)
        .expect((res) => {
          expect(res.body).toHaveProperty('statusCode', 409);
          expect(res.body.message).toContain('already exists');
        });
    });

    it('should normalize email to lowercase', async () => {
      const email = `UPPERCASE-${Date.now()}@EXAMPLE.COM`;

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: email,
          password: 'SecurePassword123!',
        })
        .expect(201);

      expect(response.body.data.email).toBe(email.toLowerCase());
    });

    it('should always assign CUSTOMER role', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Customer User',
          email: `customer-${Date.now()}@example.com`,
          password: 'SecurePassword123!',
        })
        .expect(201);

      expect(response.body.data.role).toBe('CUSTOMER');
    });

    it('should ignore client-supplied role field (security test)', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Malicious User',
          email: `malicious-${Date.now()}@example.com`,
          password: 'SecurePassword123!',
          role: 'ADMIN', // Attempt to register as ADMIN
        })
        .expect(201);

      // Should still be CUSTOMER, not ADMIN
      expect(response.body.data.role).toBe('CUSTOMER');
      expect(response.body.data.role).not.toBe('ADMIN');
    });

    it('should store password as bcrypt hash', async () => {
      const email = `hash-test-${Date.now()}@example.com`;
      const password = 'SecurePassword123!';

      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Hash Test User',
          email: email,
          password: password,
        })
        .expect(201);

      // Verify in database
      const user = await prismaService.user.findUnique({
        where: { email: email },
      });

      expect(user).toBeDefined();
      expect(user!.passwordHash).toBeDefined();
      expect(user!.passwordHash).not.toBe(password); // Not plain text
      expect(user!.passwordHash).toHaveLength(60); // Bcrypt hash length

      // Verify bcrypt format
      expect(user!.passwordHash).toMatch(/^\$2[aby]\$\d+\$/);

      // Verify password can be validated
      const isValid = await bcrypt.compare(password, user!.passwordHash);
      expect(isValid).toBe(true);
    });

    it('should not expose passwordHash in response', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Security Test User',
          email: `security-${Date.now()}@example.com`,
          password: 'SecurePassword123!',
        })
        .expect(201);

      expect(response.body.data).not.toHaveProperty('password');
      expect(response.body.data).not.toHaveProperty('passwordHash');
    });

    it('should trim whitespace from fullName', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: '  Whitespace User  ',
          email: `whitespace-${Date.now()}@example.com`,
          password: 'SecurePassword123!',
        })
        .expect(201);

      expect(response.body.data.fullName).toBe('Whitespace User');
    });

    it('should reject non-whitelisted fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: `test-${Date.now()}@example.com`,
          password: 'SecurePassword123!',
          isActive: false, // Attempt to set isActive
          maliciousField: 'malicious value',
        })
        .expect(400);

      expect(response.body.message).toContain('property');
    });
  });
});
