import {
  BadRequestException,
  ConflictException,
<<<<<<< HEAD
  InternalServerErrorException,
  UnauthorizedException,
=======
  ForbiddenException,
  Injectable,
>>>>>>> origin/main
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
<<<<<<< HEAD
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import * as bcrypt from 'bcrypt';
=======
>>>>>>> origin/main
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { BrevoEmailService } from '../notifications/brevo-email.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdminUpdateUserDto,
  LoginDto,
  RegisterDto,
  UpdateProfileDto,
} from './auth.dto';
import {
  signAccessToken,
  signRefreshToken,
  TokenUser,
  verifyRefreshToken,
} from './token.util';

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

const publicUserSelect = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  isActive: true,
  emailVerified: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
<<<<<<< HEAD
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
  ) {
    // ConfigService.get returns string from env, must parse to number for bcrypt
    const rounds = this.configService.get<string>('BCRYPT_ROUNDS', '10');
    this.bcryptRounds = parseInt(rounds, 10);
    
    // Validate bcrypt rounds
    if (isNaN(this.bcryptRounds) || this.bcryptRounds < 4 || this.bcryptRounds > 31) {
      throw new Error('BCRYPT_ROUNDS must be a number between 4 and 31');
    }
  }
=======
    private readonly email: BrevoEmailService,
  ) {}
>>>>>>> origin/main

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Email is already registered.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: dto.fullName.trim(),
        phone: dto.phone?.trim() || null,
      },
      select: publicUserSelect,
    });

    const verificationEmailSent = await this.sendVerificationEmail(
      user.id,
      user.email,
      user.fullName,
    );

    return {
      user,
      requiresEmailVerification: true,
      verificationEmailSent,
    };
  }

  async verifyEmail(token: string) {
    const rawToken = token?.trim();
    if (!rawToken) {
      throw new BadRequestException('Verification token is required.');
    }

    const record = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash: this.hashToken(rawToken) },
      include: { user: true },
    });
    if (!record) {
      throw new BadRequestException('Verification link is invalid.');
    }
    if (record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException(
        'Verification link has expired. Request a new one.',
      );
    }
    if (record.usedAt) {
      throw new BadRequestException(
        'This verification link was already used. You can log in.',
      );
    }

    const user = record.user;
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is no longer active.');
    }

    await this.prisma.emailVerificationToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });
    await this.prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, emailVerifiedAt: new Date() },
    });

    if (!user.emailVerified) {
      await this.prisma.outboxEvent.create({
        data: {
          type: 'user.registered',
          payload: {
            userId: user.id,
            email: user.email,
            fullName: user.fullName,
          },
        },
      });
    }

    const verified = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: publicUserSelect,
    });
    if (!verified) throw new NotFoundException('User was not found.');
    return this.issueSession(this.toTokenUser(verified), verified);
  }

  async resendVerification(emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && user.isActive && !user.emailVerified) {
      await this.sendVerificationEmail(user.id, user.email, user.fullName);
    }
    return {
      ok: true,
      message:
        'If the account exists and is not verified, a new verification email was sent.',
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!user.emailVerified) {
      throw new ForbiddenException(
        'Please verify your email address before logging in. Check your inbox for the verification link.',
      );
    }

    return this.issueSession(this.toTokenUser(user), {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    });
  }

  async refresh(refreshToken: string) {
    const payload = verifyRefreshToken(refreshToken);
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: publicUserSelect,
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is no longer active.');
    }
    if (!user.emailVerified) {
      throw new UnauthorizedException('Email address is not verified.');
    }
    return this.issueSession(this.toTokenUser(user), user);
  }

  logout() {
    return { ok: true };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: publicUserSelect,
    });
    if (!user) throw new NotFoundException('User was not found.');
    return user;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User was not found.');

    const data: Prisma.UserUpdateInput = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName.trim();
    if (dto.phone !== undefined) data.phone = dto.phone.trim() || null;

    let emailChanged = false;
    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (email !== user.email) {
        const conflict = await this.prisma.user.findUnique({ where: { email } });
        if (conflict) throw new ConflictException('Email is already registered.');
        data.email = email;
        data.emailVerified = false;
        data.emailVerifiedAt = null;
        emailChanged = true;
      }
    }

    if (dto.newPassword !== undefined) {
      if (!dto.currentPassword) {
        throw new BadRequestException(
          'Provide currentPassword to change the password.',
        );
      }
      const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
      if (!valid) throw new UnauthorizedException('Current password is wrong.');
      data.passwordHash = await bcrypt.hash(dto.newPassword, 12);
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: publicUserSelect,
    });

    if (emailChanged) {
      await this.sendVerificationEmail(
        updated.id,
        updated.email,
        updated.fullName,
      );
    }

    return updated;
  }

  async listUsers() {
    return this.prisma.user.findMany({
      select: publicUserSelect,
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminUpdateUser(
    adminId: string,
    userId: string,
    dto: AdminUpdateUserDto,
  ) {
    if (adminId === userId && dto.isActive === false) {
      throw new ForbiddenException('You cannot deactivate your own account.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User was not found.');
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      select: publicUserSelect,
    });
  }

  async adminDeleteUser(adminId: string, userId: string) {
    if (adminId === userId) {
      throw new ForbiddenException('You cannot delete your own account.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User was not found.');

    // Order and PaymentTransaction use onDelete: Restrict, so remove them
    // first. Cart, cart items, notifications, and verification tokens cascade
    // with the user; order items and status history cascade with the order.
    await this.prisma.$transaction(async (tx) => {
      await tx.paymentTransaction.deleteMany({
        where: { order: { userId } },
      });
      await tx.order.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { id: userId } });
    });

    return { ok: true, id: userId };
  }

  private async sendVerificationEmail(
    userId: string,
    email: string,
    fullName: string,
  ): Promise<boolean> {
    const token = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(token);

    await this.prisma.emailVerificationToken.deleteMany({
      where: { userId, usedAt: null },
    });
    await this.prisma.emailVerificationToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
      },
    });

    const baseUrl = (process.env.FRONTEND_URL ?? 'http://localhost:5173').replace(
      /\/+$/,
      '',
    );
    const link = `${baseUrl}/verify-email?token=${encodeURIComponent(token)}`;
    const safeName = this.escapeHtml(fullName || 'Customer');

    try {
      await this.email.sendEmail({
        to: email,
        toName: fullName || 'Customer',
        subject: 'Verify your Eco-Cart Grocery email',
        htmlContent: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
            <div style="background:#16a34a;color:#fff;padding:20px 24px;border-radius:8px 8px 0 0">
              <h2 style="margin:0">🌿 Eco-Cart Grocery</h2>
            </div>
            <div style="padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
              <p>Hi <strong>${safeName}</strong>,</p>
              <p>Please confirm your email address to activate your Eco-Cart Grocery account.</p>
              <p style="margin:24px 0">
                <a href="${link}" style="background:#16a34a;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">
                  Verify my email
                </a>
              </p>
              <p style="color:#6b7280;font-size:13px">This link is valid for 24 hours. If the button does not work, open this link:</p>
              <p style="color:#6b7280;font-size:13px;word-break:break-all">${link}</p>
              <p style="color:#6b7280;font-size:13px">If you did not create this account, ignore this email.</p>
            </div>
          </div>`,
      });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Verification email failed (non-fatal): ${message}`);
      return false;
    }
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private escapeHtml(value: string): string {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private toTokenUser(user: { id: string; email: string; role: string }): TokenUser {
    return {
      sub: user.id,
      email: user.email,
      role: user.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER',
    };
  }

  private issueSession(
    tokenUser: TokenUser,
    user: Record<string, unknown>,
  ) {
    return {
      user,
      accessToken: signAccessToken(tokenUser),
      refreshToken: signRefreshToken(tokenUser),
      tokenType: 'Bearer',
    };
  }

  /**
   * Login user and issue JWT token
   */
  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    // Normalize email
    const normalizedEmail = email.toLowerCase().trim();

    try {
      // Find user by email
      const user = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
      });

      // Generic error message for security (don't reveal if email exists)
      const genericError = 'Invalid email or password';

      // If user doesn't exist, throw generic error
      if (!user) {
        throw new UnauthorizedException(genericError);
      }

      // Check if account is active
      if (!user.isActive) {
        throw new UnauthorizedException(genericError);
      }

      // Verify password
      const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

      if (!isPasswordValid) {
        throw new UnauthorizedException(genericError);
      }

      // Generate JWT token
      const payload = {
        sub: user.id,
        email: user.email,
        role: user.role,
      };

      const accessToken = await this.jwtService.signAsync(payload);

      // Get token expiration in seconds
      const expiresIn = this.configService.get<string>('JWT_EXPIRES_IN', '24h');
      const expiresInSeconds = this.parseExpirationToSeconds(expiresIn);

      this.logger.log(`User logged in: ${user.email} (${user.id})`);

      // Return token and safe user information
      return {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: expiresInSeconds,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          role: user.role,
          isActive: user.isActive,
        },
      };
    } catch (error) {
      // If it's already an UnauthorizedException, re-throw it
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      // Log unexpected errors but don't expose details
      this.logger.error(
        `Login error for email ${normalizedEmail}: ${error.message}`,
        error.stack,
      );

      throw new InternalServerErrorException(
        'An error occurred during login. Please try again later.',
      );
    }
  }

  /**
   * Parse JWT expiration string to seconds
   * Supports formats like: 15m, 1h, 24h, 7d
   */
  private parseExpirationToSeconds(expiration: string): number {
    const matches = expiration.match(/^(\d+)([smhd])$/);
    if (!matches) {
      return 900; // Default to 15 minutes
    }

    const value = parseInt(matches[1], 10);
    const unit = matches[2];

    switch (unit) {
      case 's':
        return value;
      case 'm':
        return value * 60;
      case 'h':
        return value * 60 * 60;
      case 'd':
        return value * 60 * 60 * 24;
      default:
        return 900;
    }
  }
}
