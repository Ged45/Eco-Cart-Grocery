import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Auth Registration (e2e)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;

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
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/v1/auth/register', () => {
    it('should successfully register a new user', async () => {
      const uniqueEmail = `test-${Date.now()}@example.com`;

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Test User',
          email: uniqueEmail,
          password: 'TestPassword123!',
        })
        .expect(201);

      expect(response.body).toHaveProperty('statusCode', 201);
      expect(response.body).toHaveProperty('message', 'User registered successfully');
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data).toHaveProperty('email', uniqueEmail);
      expect(response.body.data).toHaveProperty('role', 'CUSTOMER');
      expect(response.body.data).not.toHaveProperty('passwordHash');
      expect(response.body.data).not.toHaveProperty('password');

      // Clean up
      await prismaService.user.deleteMany({
        where: { email: uniqueEmail },
      });
    });

    it('should return 409 for duplicate email', async () => {
      const uniqueEmail = `duplicate-${Date.now()}@example.com`;

      // First registration
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'First User',
          email: uniqueEmail,
          password: 'Password123!',
        })
        .expect(201);

      // Duplicate registration
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Second User',
          email: uniqueEmail,
          password: 'Password123!',
        })
        .expect(409);

      expect(response.body).toHaveProperty('statusCode', 409);

      // Clean up
      await prismaService.user.deleteMany({
        where: { email: uniqueEmail },
      });
    });

    it('should return 400 for invalid email', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Invalid Email User',
          email: 'not-an-email',
          password: 'Password123!',
        })
        .expect(400);

      expect(response.body).toHaveProperty('statusCode', 400);
    });

    it('should return 400 for missing fullName', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'noname@example.com',
          password: 'Password123!',
        })
        .expect(400);

      expect(response.body).toHaveProperty('statusCode', 400);
    });

    it('should return 400 for weak password', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Weak Password User',
          email: 'weak@example.com',
          password: 'weak',
        })
        .expect(400);

      expect(response.body).toHaveProperty('statusCode', 400);
    });

    it('should normalize email to lowercase', async () => {
      const uniqueEmail = `uppercase-${Date.now()}@example.com`;

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Uppercase Email User',
          email: uniqueEmail.toUpperCase(),
          password: 'Password123!',
        })
        .expect(201);

      expect(response.body.data.email).toBe(uniqueEmail.toLowerCase());

      // Clean up
      await prismaService.user.deleteMany({
        where: { email: uniqueEmail.toLowerCase() },
      });
    });

    it('should assign CUSTOMER role by default', async () => {
      const uniqueEmail = `role-${Date.now()}@example.com`;

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Role Test User',
          email: uniqueEmail,
          password: 'Password123!',
        })
        .expect(201);

      expect(response.body.data.role).toBe('CUSTOMER');

      // Clean up
      await prismaService.user.deleteMany({
        where: { email: uniqueEmail },
      });
    });

    it('should not expose password hash in response', async () => {
      const uniqueEmail = `hash-${Date.now()}@example.com`;

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Hash Test User',
          email: uniqueEmail,
          password: 'Password123!',
        })
        .expect(201);

      expect(response.body.data).not.toHaveProperty('passwordHash');
      expect(response.body.data).not.toHaveProperty('password');

      // Clean up
      await prismaService.user.deleteMany({
        where: { email: uniqueEmail },
      });
    });
  });
});
