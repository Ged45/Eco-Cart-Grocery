import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdminUpdateUserDto,
  LoginDto,
  RegisterDto,
  SyncUserDto,
  UpdateProfileDto,
} from './auth.dto';
import {
  signAccessToken,
  signRefreshToken,
  TokenUser,
  verifyRefreshToken,
} from './token.util';

const publicUserSelect = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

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

    await this.prisma.outboxEvent.create({
      data: {
        type: 'user.registered',
        payload: { userId: user.id, email: user.email, fullName: user.fullName },
      },
    });

    return this.issueSession(this.toTokenUser(user), user);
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

    return this.issueSession(this.toTokenUser(user), {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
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

    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (email !== user.email) {
        const conflict = await this.prisma.user.findUnique({ where: { email } });
        if (conflict) throw new ConflictException('Email is already registered.');
        data.email = email;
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

    return this.prisma.user.update({
      where: { id: userId },
      data,
      select: publicUserSelect,
    });
  }

  /**
   * Compatibility bridge used by the order integration tests and legacy demo
   * login flow. It upserts a user row by id. New clients must use register or
   * login so that password hashing and JWTs are enforced.
   */
  async syncUser(dto: SyncUserDto) {
    if (!dto?.id || !dto?.email || !dto?.fullName) {
      return { ok: false };
    }
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(randomBytes(24).toString('hex'), 10);
    const existing = await this.prisma.user.findUnique({ where: { id: dto.id } });
    const user = existing
      ? await this.prisma.user.update({
          where: { id: dto.id },
          data: { fullName: dto.fullName.trim() },
          select: publicUserSelect,
        })
      : await this.prisma.user.create({
          data: {
            id: dto.id,
            email,
            fullName: dto.fullName.trim(),
            passwordHash,
          },
          select: publicUserSelect,
        });
    return { ok: true, user };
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
}
