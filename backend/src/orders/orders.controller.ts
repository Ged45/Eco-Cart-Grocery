import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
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

// Temporary development identity bridge: customer requests carry x-user-id and
// administrative requests carry x-admin-id until the JWT guard from the auth
// module (KAN-1) replaces these headers with bearer-token claims.

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('orders')
  async createOrder(
    @Headers('x-user-id') userId?: string,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Body() body?: unknown,
  ) {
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
    @Headers('x-user-id') userId?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('status') status?: string,
  ) {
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
    @Headers('x-user-id') userId?: string,
    @Param('id') orderId?: string,
  ) {
    this.requireUser(userId);
    if (!orderId || !isUuid(orderId)) {
      throw new BadRequestException('Order id must be a UUID.');
    }
    return toOrderDetail(await this.ordersService.getOrder(userId, orderId));
  }

  @Patch('orders/:id/status')
  async changeStatus(
    @Headers('x-admin-id') adminId?: string,
    @Param('id') orderId?: string,
    @Body() body?: unknown,
  ) {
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
    @Headers('x-user-id') userId?: string,
    @Param('id') orderId?: string,
  ) {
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
  async expirePendingOrders(@Headers('x-admin-id') adminId?: string) {
    this.requireAdmin(adminId);
    return this.ordersService.expirePendingOrders();
  }

  @Get('admin/orders')
  async listAllOrders(
    @Headers('x-admin-id') adminId?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('status') status?: string,
  ) {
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
    @Headers('x-admin-id') adminId?: string,
    @Param('id') orderId?: string,
  ) {
    this.requireAdmin(adminId);
    if (!orderId || !isUuid(orderId)) {
      throw new BadRequestException('Order id must be a UUID.');
    }
    return toAdminOrderDetail(await this.ordersService.getAnyOrder(orderId));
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
