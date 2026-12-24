import { Module } from '@nestjs/common';
import { OrdersService } from './orders.service';

// PrismaModule is global, so no explicit import is required here.
@Module({
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
