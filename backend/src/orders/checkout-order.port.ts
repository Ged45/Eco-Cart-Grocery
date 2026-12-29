import { OrderStatus, PaymentStatus, Prisma } from '@prisma/client';
import type {
  PaymentCustomer,
  PaymentResolution,
} from '../payments/payment-gateway';

export interface ShippingSnapshot {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
}

export interface CreatePendingCheckoutInput {
  userId: string;
  idempotencyKey: string;
  requestHash: string;
  shippingAddress: ShippingSnapshot;
  customer: PaymentCustomer;
  provider: string;
  currency: string;
}

export interface CheckoutOrderRecord {
  order: {
    id: string;
    userId: string;
    status: OrderStatus;
    currency: string;
    subtotalCents: number;
    shippingCents: number;
    taxCents: number;
    totalCents: number;
    reservationExpiresAt: Date | null;
    requestHash: string;
    createdAt: Date;
    items: Array<{
      productId: string;
      productName: string;
      unit: string;
      unitPriceCents: number;
      quantity: number;
    }>;
  };
  payment: {
    id: string;
    provider: string;
    providerRef: string | null;
    attemptKey: string;
    status: PaymentStatus;
    amountCents: number;
    currency: string;
  };
  checkoutUrl: string | null;
}

export interface CheckoutOrderPort {
  findByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<CheckoutOrderRecord | null>;
  findPendingCheckout(userId: string): Promise<CheckoutOrderRecord | null>;
  createPendingCheckout(
    input: CreatePendingCheckoutInput,
  ): Promise<CheckoutOrderRecord>;
  saveCheckoutUrl(
    orderId: string,
    paymentId: string,
    checkoutUrl: string,
  ): Promise<string>;
  findPaymentForUser(
    userId: string,
    merchantReference: string,
  ): Promise<CheckoutOrderRecord | null>;
  findPaymentByReference(
    merchantReference: string,
  ): Promise<CheckoutOrderRecord | null>;
  findExpiredPayments(
    now: Date,
    userId?: string,
    afterPaymentId?: string,
  ): Promise<CheckoutOrderRecord[]>;
  applyPaymentResolution(
    paymentId: string,
    resolution: PaymentResolution,
  ): Promise<CheckoutOrderRecord>;
  expirePaymentAfterCancellation(
    paymentId: string,
  ): Promise<CheckoutOrderRecord>;
}

export const CHECKOUT_ORDER_PORT = Symbol('CHECKOUT_ORDER_PORT');

export type OrderRecordWithRelations = Prisma.OrderGetPayload<{
  include: {
    items: {
      select: {
        productId: true;
        productName: true;
        unit: true;
        unitPriceCents: true;
        quantity: true;
      };
    };
    payments: true;
  };
}>;
