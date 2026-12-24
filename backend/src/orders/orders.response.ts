import { Prisma } from '@prisma/client';

export type OrderWithRelations = Prisma.OrderGetPayload<{
  include: { items: true; payments: true };
}>;

export interface OrderHistoryItemResponse {
  id: string;
  status: string;
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  itemCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderDetailResponse extends OrderHistoryItemResponse {
  shippingAddress: Prisma.JsonValue;
  reservationExpiresAt: Date | null;
  items: Array<{
    productId: string;
    productName: string;
    unit: string;
    unitPriceCents: number;
    quantity: number;
  }>;
  payments: Array<{
    provider: string;
    status: string;
    amountCents: number;
    currency: string;
    createdAt: Date;
  }>;
}

export interface AdminOrderSummaryResponse extends OrderHistoryItemResponse {
  userId: string;
  reservationExpiresAt: Date | null;
}

export interface AdminOrderDetailResponse extends OrderDetailResponse {
  userId: string;
}

export function toAdminOrderSummary(
  order: OrderWithRelations,
): AdminOrderSummaryResponse {
  return {
    ...toOrderHistorySummary(order),
    userId: order.userId,
    reservationExpiresAt: order.reservationExpiresAt,
  };
}

export function toAdminOrderDetail(
  order: OrderWithRelations,
): AdminOrderDetailResponse {
  return {
    ...toOrderDetail(order),
    userId: order.userId,
  };
}

// requestHash and stockReleasedAt are deliberately excluded.
export function toOrderHistorySummary(
  order: OrderWithRelations,
): OrderHistoryItemResponse {
  return {
    id: order.id,
    status: order.status,
    currency: order.currency,
    subtotalCents: order.subtotalCents,
    shippingCents: order.shippingCents,
    taxCents: order.taxCents,
    totalCents: order.totalCents,
    itemCount: order.items.length,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

export function toOrderDetail(order: OrderWithRelations): OrderDetailResponse {
  return {
    ...toOrderHistorySummary(order),
    shippingAddress: order.shippingAddress,
    reservationExpiresAt: order.reservationExpiresAt,
    items: order.items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      unit: item.unit,
      unitPriceCents: item.unitPriceCents,
      quantity: item.quantity,
    })),
    payments: order.payments.map((payment) => ({
      provider: payment.provider,
      status: payment.status,
      amountCents: payment.amountCents,
      currency: payment.currency,
      createdAt: payment.createdAt,
    })),
  };
}
