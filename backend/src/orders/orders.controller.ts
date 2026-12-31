import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { getOptionalTokenUser } from '../auth/token.util';
import {
  ORDER_STATUS_VALUES,
  OrderStatusValue,
  isUuid,
  parseListOrdersQuery,
} from './orders.dto';
import {
  toAdminOrderDetail,
  toAdminOrderSummary,
  toOrderDetail,
  toOrderHistorySummary,
} from './orders.response';
import { OrdersService } from './orders.service';

// Identity resolution: a valid Bearer JWT is always authoritative. The legacy
// x-user-id / x-admin-id headers remain supported as a development bridge for
// the existing integration tests until they are migrated to JWT login.

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('orders')
  async createOrder(
    @Req() req: Request,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Body() body?: unknown,
  ) {
    const userId = this.resolveUserId(req, userIdHeader);
    this.requireUser(userId);
    if (
      typeof idempotencyKey !== 'string' ||
      idempotencyKey.trim().length === 0 ||
      idempotencyKey.length > 200
    ) {
      throw new BadRequestException(
        'Provide the Idempotency-Key header for order creation.',
      );
    }
    const items =
      typeof body === 'object' && body !== null
        ? (body as { items?: unknown }).items
        : undefined;
    const shippingAddress =
      typeof body === 'object' && body !== null
        ? (body as { shippingAddress?: unknown }).shippingAddress
        : undefined;
    const created = await this.ordersService.createOrder({
      userId,
      items,
      shippingAddress,
      idempotencyKey,
    });
    return toOrderDetail(created.order);
  }

  @Get('orders')
  async listOrders(
    @Req() req: Request,
    @Headers('x-user-id') userIdHeader?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('status') status?: string,
  ) {
    const userId = this.resolveUserId(req, userIdHeader);
    this.requireUser(userId);
    const query = parseListOrdersQuery({ limit, offset, status });
    const page = await this.ordersService.listOrders(userId, query);
    return {
      total: page.total,
      orders: page.orders.map((order) => toOrderHistorySummary(order)),
    };
  }

  @Get('orders/:id')
  async getOrder(
    @Req() req: Request,
    @Headers('x-user-id') userIdHeader?: string,
    @Param('id') orderId?: string,
  ) {
    const userId = this.resolveUserId(req, userIdHeader);
    this.requireUser(userId);
    if (!orderId || !isUuid(orderId)) {
      throw new BadRequestException('Order id must be a UUID.');
    }
    return toOrderDetail(await this.ordersService.getOrder(userId, orderId));
  }

  @Patch('orders/:id/status')
  async changeStatus(
    @Req() req: Request,
    @Headers('x-admin-id') adminIdHeader?: string,
    @Param('id') orderId?: string,
    @Body() body?: unknown,
  ) {
    const adminId = this.resolveAdminId(req, adminIdHeader);
    this.requireAdmin(adminId);
    if (!orderId || !isUuid(orderId)) {
      throw new BadRequestException('Order id must be a UUID.');
    }

    const status =
      typeof body === 'object' &&
      body !== null &&
      typeof (body as { status?: unknown }).status === 'string'
        ? (body as { status: string }).status
        : undefined;
    if (
      !status ||
      !(ORDER_STATUS_VALUES as readonly string[]).includes(status)
    ) {
      throw new BadRequestException(
        `status must be one of ${ORDER_STATUS_VALUES.join(', ')}.`,
      );
    }

    return toOrderDetail(
      await this.ordersService.changeStatus(
        orderId,
        status as OrderStatusValue,
        {
          userId: adminId as string,
          isAdmin: true,
        },
      ),
    );
  }

  @Post('orders/:id/cancel')
  async cancelOrder(
    @Req() req: Request,
    @Headers('x-user-id') userIdHeader?: string,
    @Param('id') orderId?: string,
  ) {
    const userId = this.resolveUserId(req, userIdHeader);
    this.requireUser(userId);
    if (!orderId || !isUuid(orderId)) {
      throw new BadRequestException('Order id must be a UUID.');
    }
    // Ownership check first so other users' orders surface as 404.
    await this.ordersService.getOrder(userId, orderId);
    return toOrderDetail(
      await this.ordersService.changeStatus(orderId, 'CANCELLED', {
        userId,
        isAdmin: false,
      }),
    );
  }

  @Post('orders/expire-pending')
  async expirePendingOrders(
    @Req() req: Request,
    @Headers('x-admin-id') adminIdHeader?: string,
  ) {
    const adminId = this.resolveAdminId(req, adminIdHeader);
    this.requireAdmin(adminId);
    return this.ordersService.expirePendingOrders();
  }

  @Get('orders/:id/status-history')
  async getStatusHistory(
    @Req() req: Request,
    @Headers('x-user-id') userIdHeader?: string,
    @Param('id') orderId?: string,
  ) {
    const userId = this.resolveUserId(req, userIdHeader);
    this.requireUser(userId);
    if (!orderId || !isUuid(orderId)) {
      throw new BadRequestException('Order id must be a UUID.');
    }
    return this.ordersService.getStatusHistory(orderId, userId);
  }

  @Get('admin/orders')
  async listAllOrders(
    @Req() req: Request,
    @Headers('x-admin-id') adminIdHeader?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('status') status?: string,
  ) {
    const adminId = this.resolveAdminId(req, adminIdHeader);
    this.requireAdmin(adminId);
    const query = parseListOrdersQuery({ limit, offset, status });
    const page = await this.ordersService.listAllOrders(query);
    return {
      total: page.total,
      orders: page.orders.map((order) => toAdminOrderSummary(order)),
    };
  }

  @Get('admin/orders/:id')
  async getAnyOrder(
    @Req() req: Request,
    @Headers('x-admin-id') adminIdHeader?: string,
    @Param('id') orderId?: string,
  ) {
    const adminId = this.resolveAdminId(req, adminIdHeader);
    this.requireAdmin(adminId);
    if (!orderId || !isUuid(orderId)) {
      throw new BadRequestException('Order id must be a UUID.');
    }
    return toAdminOrderDetail(await this.ordersService.getAnyOrder(orderId));
  }

  @Get('admin/orders/:id/status-history')
  async getAnyStatusHistory(
    @Req() req: Request,
    @Headers('x-admin-id') adminIdHeader?: string,
    @Param('id') orderId?: string,
  ) {
    const adminId = this.resolveAdminId(req, adminIdHeader);
    this.requireAdmin(adminId);
    if (!orderId || !isUuid(orderId)) {
      throw new BadRequestException('Order id must be a UUID.');
    }
    return this.ordersService.getStatusHistory(orderId);
  }

  private resolveUserId(req: Request, headerValue?: string): string | undefined {
    const tokenUser = getOptionalTokenUser(req);
    if (tokenUser) return tokenUser.sub;
    return process.env.NODE_ENV === 'production' ? undefined : headerValue;
  }

  private resolveAdminId(req: Request, headerValue?: string): string | undefined {
    const tokenUser = getOptionalTokenUser(req);
    if (tokenUser) {
      if (tokenUser.role !== 'ADMIN') {
        throw new ForbiddenException('Admin role required for this operation.');
      }
      return tokenUser.sub;
    }
    return process.env.NODE_ENV === 'production' ? undefined : headerValue;
  }

  private requireUser(userId: string | undefined): asserts userId is string {
    if (!userId || !isUuid(userId)) {
      throw new UnauthorizedException(
        'Provide the authenticated user id in the x-user-id header.',
      );
    }
  }

  private requireAdmin(adminId: string | undefined): asserts adminId is string {
    if (!adminId || !isUuid(adminId)) {
      throw new UnauthorizedException(
        'Provide the administrator id in the x-admin-id header.',
      );
    }
  }
}
