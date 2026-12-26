import {
  Injectable,
  ConflictException,
  InternalServerErrorException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import * as bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly bcryptRounds: number;

  constructor(
    private readonly prisma: PrismaService,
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

  async register(registerDto: RegisterDto) {
    const { fullName, email, password } = registerDto;

    // Normalize email (already transformed by DTO, but ensure consistency)
    const normalizedEmail = email.toLowerCase().trim();

    // Check if user already exists
    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw new ConflictException('An account with this email already exists');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, this.bcryptRounds);

    try {
      // Create user with CUSTOMER role (enforced by schema default)
      const user = await this.prisma.user.create({
        data: {
          fullName: fullName.trim(),
          email: normalizedEmail,
          passwordHash,
          role: 'CUSTOMER', // Explicitly set to CUSTOMER
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          // Explicitly exclude passwordHash
        },
      });

      this.logger.log(`New user registered: ${user.email} (${user.id})`);

      return user;
    } catch (error) {
      // Handle Prisma unique constraint violation (race condition)
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('An account with this email already exists');
      }

      // Log the error but don't expose internal details
      this.logger.error(
        `Failed to register user: ${error.message}`,
        error.stack,
      );

      throw new InternalServerErrorException(
        'An error occurred during registration. Please try again later.',
      );
    }
  }

  /**
   * Verify password against hash (utility method for future use)
   */
  async validatePassword(
    plainPassword: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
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
