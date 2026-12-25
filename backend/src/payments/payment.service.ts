import {
  BadGatewayException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import {
  CHECKOUT_ORDER_PORT,
  CheckoutOrderRecord,
} from '../orders/checkout-order.port';
import type { CheckoutOrderPort } from '../orders/checkout-order.port';
import { PAYMENT_GATEWAY } from './payment-gateway';
import type {
  PaymentGateway,
  PaymentTestScenario,
} from './payment-gateway';

@Injectable()
export class PaymentService {
  constructor(
    @Inject(CHECKOUT_ORDER_PORT)
    private readonly orders: CheckoutOrderPort,
    @Inject(PAYMENT_GATEWAY)
    private readonly gateway: PaymentGateway,
  ) {}

  async verifyForUser(
    userId: string,
    merchantReference: string,
    scenario?: PaymentTestScenario,
  ) {
    const record = await this.orders.findPaymentForUser(
      userId,
      merchantReference,
    );
    if (!record) {
      throw new NotFoundException('Payment attempt was not found.');
    }

    return this.verifyRecord(record, scenario);
  }

  async expireDueReservations(
    now = new Date(),
    userId?: string,
  ): Promise<void> {
    let afterPaymentId: string | undefined;
    while (true) {
      const expired = await this.orders.findExpiredPayments(
        now,
        userId,
        afterPaymentId,
      );
      for (const record of expired) {
        if (record.payment.provider !== this.gateway.provider) {
          throw new ServiceUnavailableException(
            'Expired payment provider does not match the configured gateway.',
          );
        }
        await this.settleExpiredRecord(record);
      }

      if (userId || expired.length < 100) {
        return;
      }
      afterPaymentId = expired[expired.length - 1]?.payment.id;
    }
  }

  async handleWebhook(rawBody: Buffer, signature: string | undefined) {
    const event = await this.gateway.handleWebhook(rawBody, signature);
    if (event.mode && event.mode !== this.gateway.mode) {
      throw new BadGatewayException(
        'Chapa webhook mode does not match the configured payment mode.',
      );
    }

    const record = await this.orders.findPaymentByReference(
      event.merchantReference,
    );
    if (!record || record.payment.provider !== 'chapa') {
      throw new NotFoundException('Payment attempt was not found.');
    }

    return this.verifyRecord(record);
  }

  private async verifyRecord(
    record: CheckoutOrderRecord,
    scenario?: PaymentTestScenario,
  ) {
    if (
      record.payment.status !== PaymentStatus.PENDING ||
      record.order.status !== 'PENDING_PAYMENT'
    ) {
      return this.toPaymentResponse(record);
    }
    if (record.payment.provider !== this.gateway.provider) {
      throw new ServiceUnavailableException(
        'Payment attempt provider does not match the configured gateway.',
      );
    }

    const now = new Date();
    if (
      record.order.reservationExpiresAt &&
      record.order.reservationExpiresAt <= now
    ) {
      return this.toPaymentResponse(await this.settleExpiredRecord(record));
    }
    if (!record.payment.providerRef) {
      throw new BadGatewayException(
        'Payment attempt is missing its provider reference.',
      );
    }

    const verified = await this.gateway.verifyPayment({
      orderId: record.order.id,
      merchantReference: record.payment.providerRef,
      amountCents: record.payment.amountCents,
      currency: record.payment.currency,
      ...(scenario ? { scenario } : {}),
    });
    if (
      verified.merchantReference !== record.payment.providerRef ||
      verified.amountCents !== record.payment.amountCents ||
      verified.currency !== record.payment.currency
    ) {
      throw new BadGatewayException(
        'Verified payment data does not match the stored attempt.',
      );
    }

    const updated = await this.orders.applyPaymentResolution(
      record.payment.id,
      verified.status,
    );
    return this.toPaymentResponse(updated);
  }

  private async settleExpiredRecord(
    record: CheckoutOrderRecord,
  ): Promise<CheckoutOrderRecord> {
    if (!record.payment.providerRef) {
      throw new BadGatewayException(
        'Expired payment attempt is missing its provider reference.',
      );
    }

    const state = await this.gateway.cancelPayment({
      orderId: record.order.id,
      merchantReference: record.payment.providerRef,
      amountCents: record.payment.amountCents,
      currency: record.payment.currency,
    });
    if (
      state.merchantReference !== record.payment.providerRef ||
      state.amountCents !== record.payment.amountCents ||
      state.currency !== record.payment.currency
    ) {
      throw new BadGatewayException(
        'Cancelled payment data does not match the stored attempt.',
      );
    }

    if (state.status === 'PENDING') {
      return record;
    }
    if (state.status === 'SUCCEEDED') {
      return this.orders.applyPaymentResolution(record.payment.id, 'SUCCEEDED');
    }
    return this.orders.expirePaymentAfterCancellation(record.payment.id);
  }

  private toPaymentResponse(record: CheckoutOrderRecord) {
    return {
      orderId: record.order.id,
      orderStatus: record.order.status,
      payment: {
        id: record.payment.id,
        provider: record.payment.provider,
        status: record.payment.status,
        amountCents: record.payment.amountCents,
        currency: record.payment.currency,
        transactionReference: record.payment.providerRef,
      },
    };
  }
}
