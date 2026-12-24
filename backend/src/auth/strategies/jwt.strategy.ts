import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    // Validate JWT subject exists
    if (!payload.sub) {
      throw new UnauthorizedException('Invalid token');
    }

    // Load user from database to ensure they still exist and are active
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    // Reject if user no longer exists
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Reject if user is inactive
    if (!user.isActive) {
      throw new UnauthorizedException('Account is inactive');
    }

    // Use current database role instead of token's outdated role claim
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role, // Always use the current role from database
      isActive: user.isActive,
    };
  }
}
