// Input contracts and validation for the orders module.
// Validation is implemented without class-validator until the shared DTO and
// Swagger conventions agreed in the development guide are introduced.

import { BadRequestException } from '@nestjs/common';

export interface OrderItemInput {
  productId: string;
  quantity: number;
}

export interface CreateOrderInput {
  userId: string;
  items: OrderItemInput[];
  shippingAddress: Record<string, unknown>;
  idempotencyKey: string;
}

export interface OrderActor {
  userId: string;
  isAdmin: boolean;
}

export const ORDER_STATUS_VALUES = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'EXPIRED',
] as const;

export type OrderStatusValue = (typeof ORDER_STATUS_VALUES)[number];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_PATTERN.test(value);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function validateCreateOrderInput(
  input: unknown,
): asserts input is CreateOrderInput {
  const errors: string[] = [];

  if (!isPlainObject(input)) {
    throw new BadRequestException('Request body must be a JSON object.');
  }

  if (!isUuid(input.userId)) {
    errors.push('userId must be a UUID.');
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    errors.push('items must be a non-empty array.');
  } else {
    input.items.forEach((item, index) => {
      if (!isPlainObject(item)) {
        errors.push(`items[${index}] must be an object.`);
        return;
      }
      if (!isUuid(item.productId)) {
        errors.push(`items[${index}].productId must be a UUID.`);
      }
      if (
        typeof item.quantity !== 'number' ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1
      ) {
        errors.push(`items[${index}].quantity must be a positive integer.`);
      }
    });
  }

  if (!isPlainObject(input.shippingAddress)) {
    errors.push('shippingAddress must be an object.');
  } else if (Object.keys(input.shippingAddress).length === 0) {
    errors.push('shippingAddress must not be empty.');
  }

  if (
    typeof input.idempotencyKey !== 'string' ||
    input.idempotencyKey.trim().length === 0 ||
    input.idempotencyKey.length > 200
  ) {
    errors.push(
      'idempotencyKey must be a non-empty string of at most 200 characters.',
    );
  }

  if (errors.length > 0) {
    throw new BadRequestException(errors.join(' '));
  }
}
