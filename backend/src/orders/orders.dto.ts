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

export interface ListOrdersQuery {
  limit: number;
  offset: number;
  status?: OrderStatusValue;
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

export function parseListOrdersQuery(raw: {
  limit?: string;
  offset?: string;
  status?: string;
}): ListOrdersQuery {
  const errors: string[] = [];

  let limit = 20;
  if (raw.limit !== undefined && raw.limit !== '') {
    const parsed = Number(raw.limit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      errors.push('limit must be an integer between 1 and 100.');
    } else {
      limit = parsed;
    }
  }

  let offset = 0;
  if (raw.offset !== undefined && raw.offset !== '') {
    const parsed = Number(raw.offset);
    if (!Number.isInteger(parsed) || parsed < 0) {
      errors.push('offset must be a non-negative integer.');
    } else {
      offset = parsed;
    }
  }

  let status: OrderStatusValue | undefined;
  if (raw.status !== undefined && raw.status !== '') {
    if (!(ORDER_STATUS_VALUES as readonly string[]).includes(raw.status)) {
      errors.push(`status must be one of ${ORDER_STATUS_VALUES.join(', ')}.`);
    } else {
      status = raw.status as OrderStatusValue;
    }
  }

  if (errors.length > 0) {
    throw new BadRequestException(errors.join(' '));
  }

  return { limit, offset, status };
}
