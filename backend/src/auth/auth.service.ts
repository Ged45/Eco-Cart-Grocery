import {
  Injectable,
  ConflictException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import * as bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly bcryptRounds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    this.bcryptRounds = this.configService.get<number>('BCRYPT_ROUNDS', 10);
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
}
