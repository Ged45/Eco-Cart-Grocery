import { Module } from '@nestjs/common';
<<<<<<< HEAD
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>('JWT_SECRET');
        const expiresIn = configService.get<string>('JWT_EXPIRES_IN', '24h');
        
        return {
          secret,
          signOptions: {
            expiresIn: expiresIn as any, // Type assertion for ms library compatibility
          },
        };
      },
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService, JwtStrategy, PassportModule],
=======
import { AdminRoleGuard } from '../common/guards/admin-role.guard';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminUsersController, AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

@Module({
  imports: [NotificationsModule],
  controllers: [AuthController, AdminUsersController],
  providers: [AuthService, JwtAuthGuard, AdminRoleGuard, RolesGuard],
  exports: [AuthService, JwtAuthGuard, AdminRoleGuard, RolesGuard],
>>>>>>> origin/main
})
export class AuthModule {}
