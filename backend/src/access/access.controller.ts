import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  UseGuards,
  Version,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('access')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AccessController {
  @Get('customer')
  @Version('1')
  @Roles(Role.CUSTOMER, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async customerAccess(@CurrentUser() user: any) {
    return {
      message: 'Customer access granted',
      data: {
        accessLevel: 'CUSTOMER',
        authenticatedUser: {
          id: user.id,
          email: user.email,
          role: user.role,
        },
      },
    };
  }

  @Get('admin')
  @Version('1')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async adminAccess(@CurrentUser() user: any) {
    return {
      message: 'Administrator access granted',
      data: {
        accessLevel: 'ADMIN',
        authenticatedUser: {
          id: user.id,
          email: user.email,
          role: user.role,
        },
      },
    };
  }
}
