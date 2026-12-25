import {
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { signAccessToken, signRefreshToken } from './token.util';

describe('AuthService', () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
    },
    outboxEvent: { create: jest.fn() },
  };

  const service = new AuthService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.JWT_SECRET = 'test-secret-for-unit-tests';
  });

  it('registers a customer with a hashed password and returns tokens', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockImplementation(async ({ data }: any) => ({
      id: '11111111-1111-4111-8111-111111111111',
      email: data.email,
      fullName: data.fullName,
      phone: data.phone ?? null,
      role: 'CUSTOMER',
      isActive: true,
      createdAt: new Date(),
    }));

    const result = await service.register({
      email: ' New.Customer@Example.com ',
      password: 'StrongPass123',
      fullName: 'New Customer',
    });

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ email: 'new.customer@example.com' }),
      }),
    );
    const hash = prisma.user.create.mock.calls[0][0].data.passwordHash;
    expect(hash).not.toBe('StrongPass123');
    await expect(bcrypt.compare('StrongPass123', hash)).resolves.toBe(true);
    expect(result.accessToken).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(prisma.outboxEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'user.registered' }),
      }),
    );
  });

  it('rejects duplicate registration with 409', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1' });
    await expect(
      service.register({
        email: 'taken@example.com',
        password: 'StrongPass123',
        fullName: 'Taken User',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects a wrong password with 401', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'user@example.com',
      fullName: 'User',
      passwordHash: await bcrypt.hash('RightPass123', 4),
      role: 'CUSTOMER',
      isActive: true,
      createdAt: new Date(),
    });
    await expect(
      service.login({ email: 'user@example.com', password: 'WrongPass123' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects login for an inactive account', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'user@example.com',
      passwordHash: 'x',
      role: 'CUSTOMER',
      isActive: false,
    });
    await expect(
      service.login({ email: 'user@example.com', password: 'AnyPass123' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('issues a new token pair from a valid refresh token', async () => {
    const refreshToken = signRefreshToken({
      sub: '22222222-2222-4222-8222-222222222222',
      email: 'refresh@example.com',
      role: 'CUSTOMER',
    });
    prisma.user.findUnique.mockResolvedValue({
      id: '22222222-2222-4222-8222-222222222222',
      email: 'refresh@example.com',
      fullName: 'Refresh User',
      role: 'CUSTOMER',
      isActive: true,
      createdAt: new Date(),
    });
    const refreshed = await service.refresh(refreshToken);
    expect(refreshed.accessToken).toEqual(expect.any(String));
    expect(refreshed.refreshToken).toEqual(expect.any(String));
  });

  it('rejects a refresh token that is actually an access token', async () => {
    const accessToken = signAccessToken({
      sub: '22222222-2222-4222-8222-222222222222',
      email: 'refresh@example.com',
      role: 'CUSTOMER',
    });
    await expect(service.refresh(accessToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
