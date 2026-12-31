import {
<<<<<<< HEAD
  Controller,
  Post,
  Get,
=======
>>>>>>> origin/main
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
<<<<<<< HEAD
  Version,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
=======
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminRoleGuard } from '../common/guards/admin-role.guard';
import { AuthService } from './auth.service';
import {
  AdminUpdateUserDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResendVerificationDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from './auth.dto';
import { CurrentUser } from './current-user.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';
>>>>>>> origin/main

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
<<<<<<< HEAD
  @Version('1')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60000 } }) // 5 registrations per minute
  async register(@Body() registerDto: RegisterDto) {
    const user = await this.authService.register(registerDto);
=======
  @ApiOperation({
    summary: 'Register a customer account and send a Brevo verification email',
  })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }
>>>>>>> origin/main

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify an email address with the emailed token and start a session' })
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.token);
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a new verification email' })
  resendVerification(@Body() dto: ResendVerificationDto) {
    return this.authService.resendVerification(dto.email);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in and receive access and refresh tokens (verified accounts only)' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange a refresh token for a new token pair' })
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log out (client discards its tokens)' })
  logout() {
    return this.authService.logout();
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get the current user profile' })
  me(@CurrentUser() userId: string) {
    return this.authService.getProfile(userId);
  }

  @Patch('me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Update the current user profile or password' })
  updateMe(@CurrentUser() userId: string, @Body() dto: UpdateProfileDto) {
    return this.authService.updateProfile(userId, dto);
  }
}

@ApiTags('Auth')
@ApiBearerAuth()
@Controller('admin/users')
@UseGuards(JwtAuthGuard, AdminRoleGuard)
export class AdminUsersController {
  constructor(private readonly authService: AuthService) {}

  @Get()
  @ApiOperation({ summary: 'List user accounts (Admin)' })
  list() {
    return this.authService.listUsers();
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a user role or active state (Admin)' })
  update(
    @CurrentUser() adminId: string,
    @Param('id', ParseUUIDPipe) userId: string,
    @Body() dto: AdminUpdateUserDto,
  ) {
    return this.authService.adminUpdateUser(adminId, userId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a user and their orders (Admin)' })
  delete(
    @CurrentUser() adminId: string,
    @Param('id', ParseUUIDPipe) userId: string,
  ) {
    return this.authService.adminDeleteUser(adminId, userId);
  }

  @Post('login')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } }) // 5 login attempts per minute
  async login(@Body() loginDto: LoginDto) {
    const loginResult = await this.authService.login(loginDto);

    return {
      message: 'Login successful',
      data: loginResult,
    };
  }

  @Get('me')
  @Version('1')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async getCurrentUser(@CurrentUser() user: any) {
    return {
      message: 'User profile retrieved successfully',
      data: user,
    };
  }
}
