import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../src/prisma/prisma.service';
import { PrismaModule } from '../src/prisma/prisma.module';
import * as bcrypt from 'bcrypt';

describe('Database E2E Tests (Phase 02)', () => {
  let prisma: PrismaService;
  let testUserId: string;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule],
    }).compile();

    prisma = module.get<PrismaService>(PrismaService);

    // Connect to database
    await prisma.$connect();
  });

  afterAll(async () => {
    // Clean up test user if created
    if (testUserId) {
      try {
        await prisma.user.delete({
          where: { id: testUserId },
        });
      } catch (error) {
        // Ignore if already deleted
      }
    }

    await prisma.$disconnect();
  });

  describe('Database Connection', () => {
    it('should successfully connect to PostgreSQL', async () => {
      const result = await prisma.$queryRaw`SELECT 1 as connected`;
      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });

    it('should query current database name', async () => {
      const result: any = await prisma.$queryRaw`SELECT current_database()`;
      expect(result[0].current_database).toBeDefined();
    });
  });

  describe('User Model - Create', () => {
    it('should create a customer user with hashed password', async () => {
      const plainPassword = 'TestPassword123!';
      const hashedPassword = await bcrypt.hash(plainPassword, 10);

      const user = await prisma.user.create({
        data: {
          fullName: 'Test Customer',
          email: `test-${Date.now()}@example.com`,
          passwordHash: hashedPassword,
          role: 'CUSTOMER',
        },
      });

      testUserId = user.id;

      expect(user).toBeDefined();
      expect(user.id).toBeDefined();
      expect(user.fullName).toBe('Test Customer');
      expect(user.email).toContain('test-');
      expect(user.role).toBe('CUSTOMER');
      expect(user.isActive).toBe(true);
      expect(user.createdAt).toBeInstanceOf(Date);
      expect(user.updatedAt).toBeInstanceOf(Date);
      expect(user.passwordHash).not.toBe(plainPassword);
      expect(await bcrypt.compare(plainPassword, user.passwordHash)).toBe(true);
    });

    it('should auto-generate UUID for user id', async () => {
      const user = await prisma.user.create({
        data: {
          fullName: 'UUID Test User',
          email: `uuid-test-${Date.now()}@example.com`,
          passwordHash: await bcrypt.hash('Password123!', 10),
        },
      });

      // UUID v4 format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      expect(user.id).toMatch(uuidRegex);

      // Clean up
      await prisma.user.delete({ where: { id: user.id } });
    });

    it('should default to CUSTOMER role', async () => {
      const user = await prisma.user.create({
        data: {
          fullName: 'Default Role Test',
          email: `default-role-${Date.now()}@example.com`,
          passwordHash: await bcrypt.hash('Password123!', 10),
        },
      });

      expect(user.role).toBe('CUSTOMER');

      // Clean up
      await prisma.user.delete({ where: { id: user.id } });
    });

    it('should allow creating ADMIN role', async () => {
      const user = await prisma.user.create({
        data: {
          fullName: 'Admin Test User',
          email: `admin-test-${Date.now()}@example.com`,
          passwordHash: await bcrypt.hash('Password123!', 10),
          role: 'ADMIN',
        },
      });

      expect(user.role).toBe('ADMIN');

      // Clean up
      await prisma.user.delete({ where: { id: user.id } });
    });

    it('should default isActive to true', async () => {
      const user = await prisma.user.create({
        data: {
          fullName: 'Active Test User',
          email: `active-test-${Date.now()}@example.com`,
          passwordHash: await bcrypt.hash('Password123!', 10),
        },
      });

      expect(user.isActive).toBe(true);

      // Clean up
      await prisma.user.delete({ where: { id: user.id } });
    });
  });

  describe('User Model - Unique Email Constraint', () => {
    it('should reject duplicate email addresses', async () => {
      const email = `duplicate-test-${Date.now()}@example.com`;

      // Create first user
      const firstUser = await prisma.user.create({
        data: {
          fullName: 'First User',
          email: email,
          passwordHash: await bcrypt.hash('Password123!', 10),
        },
      });

      // Attempt to create second user with same email
      await expect(
        prisma.user.create({
          data: {
            fullName: 'Second User',
            email: email, // Duplicate email
            passwordHash: await bcrypt.hash('Password456!', 10),
          },
        }),
      ).rejects.toThrow();

      // Clean up
      await prisma.user.delete({ where: { id: firstUser.id } });
    });
  });

  describe('User Model - Timestamps', () => {
    it('should automatically set createdAt and updatedAt', async () => {
      const beforeCreate = new Date();

      const user = await prisma.user.create({
        data: {
          fullName: 'Timestamp Test User',
          email: `timestamp-test-${Date.now()}@example.com`,
          passwordHash: await bcrypt.hash('Password123!', 10),
        },
      });

      const afterCreate = new Date();

      expect(user.createdAt.getTime()).toBeGreaterThanOrEqual(beforeCreate.getTime());
      expect(user.createdAt.getTime()).toBeLessThanOrEqual(afterCreate.getTime());
      expect(user.updatedAt.getTime()).toBeGreaterThanOrEqual(beforeCreate.getTime());
      expect(user.updatedAt.getTime()).toBeLessThanOrEqual(afterCreate.getTime());

      // Clean up
      await prisma.user.delete({ where: { id: user.id } });
    });

    it('should update updatedAt on modification', async () => {
      const user = await prisma.user.create({
        data: {
          fullName: 'Update Test User',
          email: `update-test-${Date.now()}@example.com`,
          passwordHash: await bcrypt.hash('Password123!', 10),
        },
      });

      const originalUpdatedAt = user.updatedAt;

      // Wait a bit to ensure timestamp difference
      await new Promise((resolve) => setTimeout(resolve, 100));

      const updatedUser = await prisma.user.update({
        where: { id: user.id },
        data: { fullName: 'Updated Name' },
      });

      expect(updatedUser.updatedAt.getTime()).toBeGreaterThan(originalUpdatedAt.getTime());

      // Clean up
      await prisma.user.delete({ where: { id: user.id } });
    });
  });

  describe('User Model - Query Operations', () => {
    it('should find user by email', async () => {
      const email = `find-test-${Date.now()}@example.com`;

      const createdUser = await prisma.user.create({
        data: {
          fullName: 'Find Test User',
          email: email,
          passwordHash: await bcrypt.hash('Password123!', 10),
        },
      });

      const foundUser = await prisma.user.findUnique({
        where: { email: email },
      });

      expect(foundUser).toBeDefined();
      expect(foundUser?.id).toBe(createdUser.id);
      expect(foundUser?.email).toBe(email);

      // Clean up
      await prisma.user.delete({ where: { id: createdUser.id } });
    });

    it('should filter users by role', async () => {
      const adminUser = await prisma.user.create({
        data: {
          fullName: 'Admin Filter Test',
          email: `admin-filter-${Date.now()}@example.com`,
          passwordHash: await bcrypt.hash('Password123!', 10),
          role: 'ADMIN',
        },
      });

      const admins = await prisma.user.findMany({
        where: { role: 'ADMIN' },
      });

      expect(admins.length).toBeGreaterThan(0);
      expect(admins.some((u) => u.id === adminUser.id)).toBe(true);

      // Clean up
      await prisma.user.delete({ where: { id: adminUser.id } });
    });

    it('should filter users by isActive', async () => {
      const inactiveUser = await prisma.user.create({
        data: {
          fullName: 'Inactive Test User',
          email: `inactive-test-${Date.now()}@example.com`,
          passwordHash: await bcrypt.hash('Password123!', 10),
          isActive: false,
        },
      });

      const inactiveUsers = await prisma.user.findMany({
        where: { isActive: false },
      });

      expect(inactiveUsers.some((u) => u.id === inactiveUser.id)).toBe(true);

      // Clean up
      await prisma.user.delete({ where: { id: inactiveUser.id } });
    });
  });

  describe('Password Hashing', () => {
    it('should properly hash and verify passwords with bcrypt', async () => {
      const plainPassword = 'SuperSecurePassword123!@#';
      const hashedPassword = await bcrypt.hash(plainPassword, 10);

      expect(hashedPassword).not.toBe(plainPassword);
      expect(hashedPassword).toHaveLength(60); // bcrypt hash length
      expect(await bcrypt.compare(plainPassword, hashedPassword)).toBe(true);
      expect(await bcrypt.compare('WrongPassword', hashedPassword)).toBe(false);
    });
  });

  describe('Admin Seed Verification', () => {
    it('should have admin user from seed script', async () => {
      const adminEmail = process.env.ADMIN_EMAIL || 'admin@ecocart.com';

      const admin = await prisma.user.findUnique({
        where: { email: adminEmail },
      });

      expect(admin).toBeDefined();
      expect(admin?.role).toBe('ADMIN');
      expect(admin?.isActive).toBe(true);
      expect(admin?.fullName).toBeDefined();
    });
  });
});
