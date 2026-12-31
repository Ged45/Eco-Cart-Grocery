import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { createHash } from 'node:crypto';
import {
  CHECKOUT_ORDER_PORT,
  CheckoutOrderRecord,
} from '../orders/checkout-order.port';
import type { CheckoutOrderPort } from '../orders/checkout-order.port';
import {
  InitializePaymentInput,
  PAYMENT_GATEWAY,
} from '../payments/payment-gateway';
import type { PaymentGateway } from '../payments/payment-gateway';
import { PaymentService } from '../payments/payment.service';
import {
  CheckoutPaymentDto,
  ShippingAddressDto,
} from './dto/shipping-address.dto';

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(CHECKOUT_ORDER_PORT)
    private readonly orders: CheckoutOrderPort,
    @Inject(PAYMENT_GATEWAY)
    private readonly paymentGateway: PaymentGateway,
    private readonly paymentService: PaymentService,
  ) {}

  async submit(
    userId: string,
    rawIdempotencyKey: unknown,
    shippingAddress: ShippingAddressDto,
    payment: CheckoutPaymentDto,
  ) {
    const idempotencyKey = this.validateIdempotencyKey(rawIdempotencyKey);
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          shippingAddress: {
            fullName: shippingAddress.fullName,
            email: shippingAddress.email,
            phone: shippingAddress.phone,
            address: shippingAddress.address,
            city: shippingAddress.city,
            region: shippingAddress.region,
            postalCode: shippingAddress.postalCode,
            country: shippingAddress.country,
          },
          payment: {
            provider: payment.provider,
            currency: payment.currency,
            customer: {
              email: payment.customer.email,
              firstName: payment.customer.firstName,
              lastName: payment.customer.lastName,
              phoneNumber: payment.customer.phoneNumber,
            },
          },
        }),
      )
      .digest('hex');

    await this.paymentService.expireDueReservations(new Date(), userId);
    const existing = await this.orders.findByIdempotencyKey(
      userId,
      idempotencyKey,
    );
    if (existing) {
      this.assertSameRequest(existing, requestHash);
      return this.initializeOrReturn(existing, payment);
    }

    const record = await this.orders.createPendingCheckout({
      userId,
      idempotencyKey,
      requestHash,
      shippingAddress,
      customer: payment.customer,
      provider: this.paymentGateway.provider,
      currency: payment.currency,
    });
    this.assertSameRequest(record, requestHash);
    return this.initializeOrReturn(record, payment);
  }

  async getPending(userId: string) {
    await this.paymentService.expireDueReservations(new Date(), userId);
    const record = await this.orders.findPendingCheckout(userId);
    return record ? this.toCheckoutResponse(record) : null;
  }

  private async initializeOrReturn(
    record: CheckoutOrderRecord,
    payment: CheckoutPaymentDto,
  ) {
    if (
      record.payment.status !== PaymentStatus.PENDING ||
      record.order.status !== 'PENDING_PAYMENT'
    ) {
      return this.toCheckoutResponse(record);
    }
    if (
      record.order.reservationExpiresAt &&
      record.order.reservationExpiresAt <= new Date()
    ) {
      return this.toCheckoutResponse(record);
    }
    if (record.checkoutUrl) {
      return this.toCheckoutResponse(record);
    }

    if (!record.payment.providerRef) {
      throw new ConflictException(
        'Payment attempt is missing its provider reference.',
      );
    }

    const input: InitializePaymentInput = {
      orderId: record.order.id,
      merchantReference: record.payment.providerRef,
      idempotencyKey: record.payment.attemptKey,
      amountCents: record.payment.amountCents,
      currency: record.payment.currency,
      customer: payment.customer,
    };
    const initialized = await this.paymentGateway.initializePayment(input);
    const checkoutUrl = await this.orders.saveCheckoutUrl(
      record.order.id,
      record.payment.id,
      initialized.checkoutUrl,
    );
    return this.toCheckoutResponse({ ...record, checkoutUrl });
  }

  private assertSameRequest(
    record: CheckoutOrderRecord,
    requestHash: string,
  ): void {
    if (record.order.requestHash !== requestHash) {
      throw new ConflictException(
        'Idempotency-Key was already used with a different checkout request.',
      );
    }
  }

  private validateIdempotencyKey(value: unknown): string {
    if (
      typeof value !== 'string' ||
      value.length < 8 ||
      value.length > 128 ||
      !/^[a-zA-Z0-9._:-]+$/.test(value)
    ) {
      throw new BadRequestException(
        'Idempotency-Key must be 8-128 URL-safe characters.',
      );
    }

    return value;
  }

  private toCheckoutResponse(record: CheckoutOrderRecord) {
    return {
      id: record.order.id,
      status: record.order.status,
      currency: record.order.currency,
      subtotalCents: record.order.subtotalCents,
      shippingCents: record.order.shippingCents,
      taxCents: record.order.taxCents,
      totalCents: record.order.totalCents,
      reservationExpiresAt: record.order.reservationExpiresAt,
      items: record.order.items,
      createdAt: record.order.createdAt,
      payment: {
        id: record.payment.id,
        provider: record.payment.provider,
        status: record.payment.status,
        transactionReference: record.payment.providerRef,
        checkoutUrl: record.checkoutUrl,
      },
    };
  }
}
