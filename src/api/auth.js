import { api } from './client.js';

export function login(email, password) {
  return api.post('/auth/login', { email, password });
}

export function register(email, password, fullName) {
  return api.post('/auth/register', { email, password, fullName });
}
