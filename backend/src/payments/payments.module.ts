import { Module } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { OrdersIntegrationModule } from '../orders/orders-integration.module';
import { LiveChapaGateway } from './live-chapa.gateway';
import { MockChapaGateway } from './mock-chapa.gateway';
import { PAYMENT_GATEWAY } from './payment-gateway';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';

@Module({
  imports: [OrdersIntegrationModule],
  controllers: [PaymentController],
  providers: [
    PaymentService,
    {
      provide: PAYMENT_GATEWAY,
      useFactory: () => {
        // Read process.env directly so the module also boots in isolated
        // contract tests that mock the ConfigModule.
        const config = {
          get: <T = string>(key: string): T | undefined =>
            process.env[key] as T | undefined,
        } as unknown as ConfigService;
        const environment = config.get<string>('CHAPA_ENV') ?? 'mock';
        if (environment === 'mock') {
          if (config.get<string>('NODE_ENV') === 'production') {
            throw new Error('CHAPA_ENV=mock is not allowed in production.');
          }
          return new MockChapaGateway();
        }
        if (environment === 'chapa') {
          if (
            config.get<string>('NODE_ENV') === 'production' &&
            !config.get<string>('CHAPA_MODE')
          ) {
            throw new Error('CHAPA_MODE must be configured in production.');
          }
          return new LiveChapaGateway(config);
        }
        throw new Error('CHAPA_ENV must be either mock or chapa.');
      },
    },
  ],
  exports: [PAYMENT_GATEWAY, PaymentService],
})
export class PaymentsModule {}
