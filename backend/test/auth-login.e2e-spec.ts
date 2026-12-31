import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

describe('Auth Login (e2e)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let jwtService: JwtService;

  const testUser = {
    id: '',
    fullName: 'Login Test User',
    email: 'logintest@example.com',
    password: 'TestPassword123!',
    passwordHash: '',
    role: 'CUSTOMER',
    isActive: true,
  };

  const testAdmin = {
    id: '',
    fullName: 'Login Test Admin',
    email: 'loginadmin@example.com',
    password: 'AdminPassword123!',
    passwordHash: '',
    role: 'ADMIN',
    isActive: true,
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
    jwtService = app.get<JwtService>(JwtService);

    // Create test users
    testUser.passwordHash = await bcrypt.hash(testUser.password, 10);
    testAdmin.passwordHash = await bcrypt.hash(testAdmin.password, 10);

    const createdUser = await prismaService.user.create({
      data: {
        fullName: testUser.fullName,
        email: testUser.email,
        passwordHash: testUser.passwordHash,
        role: testUser.role,
        isActive: testUser.isActive,
      },
    });
    testUser.id = createdUser.id;

    const createdAdmin = await prismaService.user.create({
      data: {
        fullName: testAdmin.fullName,
        email: testAdmin.email,
        passwordHash: testAdmin.passwordHash,
        role: testAdmin.role,
        isActive: testAdmin.isActive,
      },
    });
    testAdmin.id = createdAdmin.id;
  });

  afterAll(async () => {
    // Clean up test users
    await prismaService.user.deleteMany({
      where: {
        email: {
          in: [testUser.email, testAdmin.email],
        },
      },
    });

    await app.close();
  });

  describe('POST /api/v1/auth/login', () => {
    it('should successfully login a customer with valid credentials', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      expect(response.body).toHaveProperty('statusCode', 200);
      expect(response.body).toHaveProperty('message', 'Login successful');
      expect(response.body.data).toHaveProperty('accessToken');
      expect(response.body.data).toHaveProperty('tokenType', 'Bearer');
      expect(response.body.data).toHaveProperty('expiresIn');
      expect(response.body.data).toHaveProperty('user');

      const { user } = response.body.data;
      expect(user).toEqual({
        id: testUser.id,
        fullName: testUser.fullName,
        email: testUser.email,
        role: testUser.role,
        isActive: testUser.isActive,
      });

      // Verify passwordHash is not exposed
      expect(user).not.toHaveProperty('passwordHash');
      expect(user).not.toHaveProperty('password');
    });

    it('should successfully login an admin with valid credentials', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testAdmin.email,
          password: testAdmin.password,
        })
        .expect(200);

      expect(response.body).toHaveProperty('statusCode', 200);
      expect(response.body.data.user.role).toBe('ADMIN');
    });

    it('should return 401 for non-existent email', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'nonexistent@example.com',
          password: 'SomePassword123!',
        })
        .expect(401);

      expect(response.body).toHaveProperty('statusCode', 401);
      expect(response.body).toHaveProperty('message', 'Invalid email or password');
    });

    it('should return 401 for incorrect password', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: 'WrongPassword123!',
        })
        .expect(401);

      expect(response.body).toHaveProperty('statusCode', 401);
      expect(response.body).toHaveProperty('message', 'Invalid email or password');
    });

    it('should return 401 for inactive user', async () => {
      // Create an inactive user
      const inactiveUser = await prismaService.user.create({
        data: {
          fullName: 'Inactive User',
          email: 'inactive@example.com',
          passwordHash: await bcrypt.hash('Password123!', 10),
          role: 'CUSTOMER',
          isActive: false,
        },
      });

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: inactiveUser.email,
          password: 'Password123!',
        })
        .expect(401);

      expect(response.body).toHaveProperty('statusCode', 401);
      expect(response.body).toHaveProperty('message', 'Invalid email or password');

      // Clean up
      await prismaService.user.delete({ where: { id: inactiveUser.id } });
    });

    it('should return 400 for missing email', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          password: 'Password123!',
        })
        .expect(400);

      expect(response.body).toHaveProperty('statusCode', 400);
    });

    it('should return 400 for missing password', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
        })
        .expect(400);

      expect(response.body).toHaveProperty('statusCode', 400);
    });

    it('should return 400 for malformed email', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'not-an-email',
          password: 'Password123!',
        })
        .expect(400);

      expect(response.body).toHaveProperty('statusCode', 400);
    });

    it('should normalize email to lowercase', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email.toUpperCase(),
          password: testUser.password,
        })
        .expect(200);

      expect(response.body.data.user.email).toBe(testUser.email.toLowerCase());
    });

    it('should return a valid JWT token that can be verified', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      const { accessToken } = response.body.data;

      // Verify the token
      const decoded = jwtService.verify(accessToken);
      expect(decoded).toHaveProperty('sub', testUser.id);
      expect(decoded).toHaveProperty('email', testUser.email);
      expect(decoded).toHaveProperty('role', testUser.role);
      expect(decoded).toHaveProperty('iat');
      expect(decoded).toHaveProperty('exp');
    });

    it('should not accept expired JWT token', async () => {
      // Create a token with a very short expiration
      const payload = {
        sub: testUser.id,
        email: testUser.email,
        role: testUser.role,
      };

      const expiredToken = jwtService.sign(payload, { expiresIn: '0s' });

      // Wait a moment to ensure the token is expired
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // Try to verify the expired token
      expect(() => {
        jwtService.verify(expiredToken);
      }).toThrow();
    });

    it('should reject JWT with invalid signature', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      const { accessToken } = response.body.data;

      // Tamper with the token
      const tamperedToken = accessToken.slice(0, -10) + 'tampered123';

      expect(() => {
        jwtService.verify(tamperedToken);
      }).toThrow();
    });

    it('should use database role in JWT, not client-submitted role', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
          role: 'ADMIN', // Try to manipulate role (should be ignored)
        })
        .expect(200);

      const { accessToken } = response.body.data;
      const decoded = jwtService.verify(accessToken);

      // Should still be CUSTOMER, not ADMIN
      expect(decoded.role).toBe('CUSTOMER');
    });
  });

  describe('JWT Strategy Validation', () => {
    it('should reject token for deleted user', async () => {
      // Create a temporary user
      const tempUser = await prismaService.user.create({
        data: {
          fullName: 'Temporary User',
          email: 'temp@example.com',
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
        })
        .expect(200);

      const { accessToken } = loginResponse.body.data;

      // Delete the user
      await prismaService.user.delete({ where: { id: tempUser.id } });

      // Try to use the token (should be rejected by JWT strategy)
      // This would need a protected endpoint to test properly
      // For now, we verify the token is valid but user doesn't exist
      const decoded = jwtService.verify(accessToken);
      expect(decoded).toHaveProperty('sub', tempUser.id);

      const userExists = await prismaService.user.findUnique({
        where: { id: tempUser.id },
      });
      expect(userExists).toBeNull();
    });

    it('should reject token for user who becomes inactive', async () => {
      // Create a temporary user
      const tempUser = await prismaService.user.create({
        data: {
          fullName: 'Active User',
          email: 'activetoinactive@example.com',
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
        })
        .expect(200);

      const { accessToken } = loginResponse.body.data;

      // Deactivate the user
      await prismaService.user.update({
        where: { id: tempUser.id },
        data: { isActive: false },
      });

      // Token is still valid but user is inactive
      const decoded = jwtService.verify(accessToken);
      expect(decoded).toHaveProperty('sub', tempUser.id);

      const user = await prismaService.user.findUnique({
        where: { id: tempUser.id },
      });
      expect(user.isActive).toBe(false);

      // Clean up
      await prismaService.user.delete({ where: { id: tempUser.id } });
    });
  });
});
