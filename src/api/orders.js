import { api } from './client.js';

export function getMyOrders(page = 1) {
  return api.get(`/orders/my?page=${page}`);
}

export function getOrder(id) {
  return api.get(`/orders/${id}`);
}

export function createOrder(items, shippingAddress, idempotencyKey) {
  return api.post('/orders', { items, shippingAddress, idempotencyKey });
}
