import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { BrevoEmailService } from '../notifications/brevo-email.service';
import { signAccessToken, signRefreshToken } from './token.util';

describe('AuthService', () => {
  const prisma = {
    $transaction: jest.fn(),
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      delete: jest.fn(),
    },
    order: { deleteMany: jest.fn() },
    paymentTransaction: { deleteMany: jest.fn() },
    outboxEvent: { create: jest.fn() },
    emailVerificationToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const email = { sendEmail: jest.fn() };

  const service = new AuthService(
    prisma as unknown as PrismaService,
    email as unknown as BrevoEmailService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockReset();
    prisma.user.create.mockReset();
    prisma.user.update.mockReset().mockResolvedValue({});
    prisma.user.delete.mockReset().mockResolvedValue({});
    prisma.order.deleteMany.mockReset().mockResolvedValue({ count: 1 });
    prisma.paymentTransaction.deleteMany
      .mockReset()
      .mockResolvedValue({ count: 1 });
    prisma.$transaction
      .mockReset()
      .mockImplementation(async (cb: (tx: typeof prisma) => unknown) =>
        cb(prisma),
      );
    prisma.outboxEvent.create.mockReset().mockResolvedValue({});
    prisma.emailVerificationToken.create.mockReset().mockResolvedValue({});
    prisma.emailVerificationToken.findUnique.mockReset();
    prisma.emailVerificationToken.update.mockReset().mockResolvedValue({});
    prisma.emailVerificationToken.deleteMany
      .mockReset()
      .mockResolvedValue({ count: 0 });
    email.sendEmail.mockReset().mockResolvedValue(undefined);
    process.env.JWT_SECRET = 'test-secret-for-unit-tests';
    process.env.FRONTEND_URL = 'http://localhost:5173';
  });

  it('registers a customer, sends a Brevo verification email, and withholds the session', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockImplementation(async ({ data }: any) => ({
      id: '11111111-1111-4111-8111-111111111111',
      email: data.email,
      fullName: data.fullName,
      phone: data.phone ?? null,
      role: 'CUSTOMER',
      isActive: true,
      emailVerified: false,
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

    expect(result.requiresEmailVerification).toBe(true);
    expect(result.verificationEmailSent).toBe(true);
    expect(result).not.toHaveProperty('accessToken');
    expect(prisma.emailVerificationToken.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: '11111111-1111-4111-8111-111111111111',
          tokenHash: expect.any(String),
        }),
      }),
    );
    expect(email.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'new.customer@example.com',
        subject: expect.stringContaining('Verify'),
        htmlContent: expect.stringContaining('/verify-email?token='),
      }),
    );
    // The raw token must not be stored; only its SHA-256 hash is saved.
    const stored = prisma.emailVerificationToken.create.mock.calls[0][0].data
      .tokenHash;
    const html: string = email.sendEmail.mock.calls[0][0].htmlContent;
    const rawToken = decodeURIComponent(
      html.match(/verify-email\?token=([^"&\s<]+)/)![1],
    );
    expect(stored).toBe(createHash('sha256').update(rawToken).digest('hex'));

    // Welcome notification is queued only after verification succeeds.
    expect(prisma.outboxEvent.create).not.toHaveBeenCalled();
  });

  it('still registers when Brevo fails and reports verificationEmailSent=false', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'new@example.com',
      fullName: 'New User',
      role: 'CUSTOMER',
      isActive: true,
      emailVerified: false,
      createdAt: new Date(),
    });
    email.sendEmail.mockRejectedValue(new Error('Brevo API error 401'));

    const result = await service.register({
      email: 'new@example.com',
      password: 'StrongPass123',
      fullName: 'New User',
    });

    expect(result.verificationEmailSent).toBe(false);
    expect(result.requiresEmailVerification).toBe(true);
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

  it('verifies an email token, marks the account verified, and returns a session', async () => {
    const rawToken = 'valid-raw-token';
    prisma.emailVerificationToken.findUnique.mockResolvedValue({
      id: 'tok-1',
      userId: 'u1',
      tokenHash: createHash('sha256').update(rawToken).digest('hex'),
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      createdAt: new Date(),
      user: {
        id: 'u1',
        email: 'verify@example.com',
        fullName: 'Verify User',
        role: 'CUSTOMER',
        isActive: true,
        emailVerified: false,
        createdAt: new Date(),
      },
    });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'verify@example.com',
      fullName: 'Verify User',
      phone: null,
      role: 'CUSTOMER',
      isActive: true,
      emailVerified: true,
      createdAt: new Date(),
    });

    const session = await service.verifyEmail(rawToken);

    expect(prisma.emailVerificationToken.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'tok-1' },
        data: { usedAt: expect.any(Date) },
      }),
    );
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'u1' },
        data: { emailVerified: true, emailVerifiedAt: expect.any(Date) },
      }),
    );
    expect(prisma.outboxEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'user.registered' }),
      }),
    );
    expect(session.accessToken).toEqual(expect.any(String));
    expect(session.refreshToken).toEqual(expect.any(String));
    expect(session.user.emailVerified).toBe(true);
  });

  it('rejects an unknown or expired verification token', async () => {
    const rawToken = 'bad-token';
    prisma.emailVerificationToken.findUnique.mockResolvedValue(null);
    await expect(service.verifyEmail(rawToken)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    prisma.emailVerificationToken.findUnique.mockResolvedValue({
      id: 'tok-2',
      expiresAt: new Date(Date.now() - 1_000),
      usedAt: null,
      user: { id: 'u1', isActive: true, emailVerified: false },
    });
    await expect(service.verifyEmail(rawToken)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a reused verification token', async () => {
    prisma.emailVerificationToken.findUnique.mockResolvedValue({
      id: 'tok-3',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
      user: { id: 'u1', isActive: true, emailVerified: true },
    });
    await expect(service.verifyEmail('used-token')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('sends a new verification email only for an unverified existing account', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'pending@example.com',
      fullName: 'Pending User',
      isActive: true,
      emailVerified: false,
    });
    const result = await service.resendVerification(' Pending@Example.com ');
    expect(result.ok).toBe(true);
    expect(email.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'pending@example.com' }),
    );

    email.sendEmail.mockClear();
    prisma.user.findUnique.mockResolvedValue({
      id: 'u2',
      email: 'done@example.com',
      fullName: 'Done User',
      isActive: true,
      emailVerified: true,
    });
    await service.resendVerification('done@example.com');
    expect(email.sendEmail).not.toHaveBeenCalled();

    prisma.user.findUnique.mockResolvedValue(null);
    const unknown = await service.resendVerification('missing@example.com');
    expect(unknown.ok).toBe(true);
    expect(email.sendEmail).not.toHaveBeenCalled();
  });

  it('rejects login until the email is verified', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'unverified@example.com',
      fullName: 'Unverified User',
      phone: null,
      role: 'CUSTOMER',
      passwordHash: await bcrypt.hash('RightPass123', 4),
      isActive: true,
      emailVerified: false,
      createdAt: new Date(),
    });
    await expect(
      service.login({ email: 'unverified@example.com', password: 'RightPass123' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a wrong password with 401', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'user@example.com',
      fullName: 'User',
      passwordHash: await bcrypt.hash('RightPass123', 4),
      role: 'CUSTOMER',
      isActive: true,
      emailVerified: true,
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
      emailVerified: true,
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
      emailVerified: true,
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

  describe('adminDeleteUser', () => {
    const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    it('deletes payments, orders, then the user in one transaction', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: userId, role: 'CUSTOMER' });
      const calls: string[] = [];
      prisma.paymentTransaction.deleteMany.mockImplementation(async () => {
        calls.push('payments');
        return { count: 1 };
      });
      prisma.order.deleteMany.mockImplementation(async () => {
        calls.push('orders');
        return { count: 1 };
      });
      prisma.user.delete.mockImplementation(async () => {
        calls.push('user');
        return {};
      });

      const result = await service.adminDeleteUser(adminId, userId);

      expect(result).toEqual({ ok: true, id: userId });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.paymentTransaction.deleteMany).toHaveBeenCalledWith({
        where: { order: { userId } },
      });
      expect(prisma.order.deleteMany).toHaveBeenCalledWith({
        where: { userId },
      });
      expect(prisma.user.delete).toHaveBeenCalledWith({
        where: { id: userId },
      });
      expect(calls).toEqual(['payments', 'orders', 'user']);
    });

    it('rejects deleting your own account', async () => {
      await expect(
        service.adminDeleteUser(adminId, adminId),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(prisma.user.delete).not.toHaveBeenCalled();
    });

    it('returns 404 when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(
        service.adminDeleteUser(adminId, userId),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.user.delete).not.toHaveBeenCalled();
    });
  });
});
