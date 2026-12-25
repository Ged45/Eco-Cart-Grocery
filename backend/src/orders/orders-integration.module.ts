import { Module } from '@nestjs/common';
import { CHECKOUT_ORDER_PORT } from './checkout-order.port';
import { PrismaCheckoutOrderAdapter } from './prisma-checkout-order.adapter';

@Module({
  providers: [
    PrismaCheckoutOrderAdapter,
    {
      provide: CHECKOUT_ORDER_PORT,
      useExisting: PrismaCheckoutOrderAdapter,
    },
  ],
  exports: [CHECKOUT_ORDER_PORT],
})
export class OrdersIntegrationModule {}
