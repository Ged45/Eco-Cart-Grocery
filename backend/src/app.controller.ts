import { Body, Controller, Get, Post } from '@nestjs/common';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('health')
  getHealth() {
    return { status: 'ok' };
  }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  // Simulated-login bridge: upserts a minimal user row so the FK on Order
  // is satisfied when a checkout is placed. Replaced by the real auth module
  // (KAN-1) which issues a JWT and creates the user through proper registration.
  @Post('auth/sync')
  async syncUser(
    @Body() body: { id?: string; email?: string; fullName?: string },
  ) {
    const { id, email, fullName } = body ?? {};
    if (!id || !email) {
      return { ok: false, reason: 'id and email required' };
    }
    const user = await this.prisma.user.upsert({
      where: { id },
      create: {
        id,
        email,
        fullName: fullName ?? email,
        passwordHash: '',
        role: 'CUSTOMER',
      },
      update: {
        email,
        fullName: fullName ?? email,
      },
      select: { id: true, email: true, role: true },
    });
    return { ok: true, user };
  }
}
