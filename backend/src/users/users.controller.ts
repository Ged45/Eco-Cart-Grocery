import {
  Controller,
  Get,
  Patch,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Version,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('profile')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async getProfile(@CurrentUser() user: any) {
    const profile = await this.usersService.getProfile(user.id);

    return {
      message: 'Profile retrieved successfully',
      data: profile,
    };
  }

  @Patch('profile')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  async updateProfile(
    @CurrentUser() user: any,
    @Body() updateProfileDto: UpdateProfileDto,
  ) {
    const updatedProfile = await this.usersService.updateProfile(
      user.id,
      updateProfileDto,
    );

    return {
      message: 'Profile updated successfully',
      data: updatedProfile,
    };
  }

  @Patch('change-password')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 60000 } }) // 3 password change attempts per minute
  async changePassword(
    @CurrentUser() user: any,
    @Body() changePasswordDto: ChangePasswordDto,
  ) {
    const result = await this.usersService.changePassword(
      user.id,
      changePasswordDto,
    );

    return {
      message: result.message,
      data: null,
    };
  }
}
