import { Module } from '@nestjs/common';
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
})
export class AuthModule {}
