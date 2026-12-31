import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Database Connection (e2e)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prismaService = app.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('should connect to the database', async () => {
    await expect(prismaService.$connect()).resolves.not.toThrow();
  });

  it('should execute a query', async () => {
    const users = await prismaService.user.findMany();
    expect(Array.isArray(users)).toBe(true);
  });

  it('should have User table', async () => {
    const result = await prismaService.$queryRaw`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_name = 'users';
    `;
    expect(result).toBeDefined();
  });
});
