export type CatalogueRoutingKey =
  | 'product.created'
  | 'product.updated'
  | 'product.deleted'
  | 'product.stock.updated'
  | 'product.stock.low';

export interface DomainEventEnvelope<T = unknown> {
  eventId: string;
  eventType: CatalogueRoutingKey;
  occurredAt: string;
  producer: 'product-catalogue-module';
  version: 1;
  data: T;
}

export interface ProductEventPayload {
  productId: string;
  slug: string;
  name: string;
  priceCents: number;
  unit: string;
  stock: number;
  organic: boolean;
  categoryId: string;
  isActive: boolean;
}

export interface StockUpdatedPayload {
  productId: string;
  slug: string;
  previousStock: number;
  newStock: number;
  delta: number;
  reason: string;
}

export interface LowStockPayload {
  productId: string;
  slug: string;
  name: string;
  stock: number;
  threshold: number;
}
