const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api/v1';

function getToken() {
  return localStorage.getItem('eco_cart_token');
}

function buildQuery(filters) {
  const params = new URLSearchParams();
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.status) params.set('status', filters.status);
  if (filters.productId) params.set('productId', filters.productId);
  if (filters.categoryId) params.set('categoryId', filters.categoryId);
  if (filters.page) params.set('page', filters.page);
  if (filters.limit) params.set('limit', filters.limit);
  return params.toString();
}

async function authFetch(path, options = {}) {
  const token = getToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.message ?? `HTTP ${res.status}`);
  }
  return res;
}

export async function getReportSummary(filters = {}) {
  const q = buildQuery(filters);
  const res = await authFetch(`/reports/summary?${q}`);
  return res.json();
}

export async function getSalesByProduct(filters = {}) {
  const q = buildQuery(filters);
  const res = await authFetch(`/reports/sales-by-product?${q}`);
  return res.json();
}

export async function getSalesByCategory(filters = {}) {
  const q = buildQuery(filters);
  const res = await authFetch(`/reports/sales-by-category?${q}`);
  return res.json();
}

export async function getDetailedOrders(filters = {}) {
  const q = buildQuery(filters);
  const res = await authFetch(`/reports/orders?${q}`);
  return res.json();
}

export async function downloadPdf(filters = {}) {
  const q = buildQuery(filters);
  const res = await authFetch(`/reports/export/pdf?${q}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `eco-cart-sales-report-${new Date().toISOString().split('T')[0]}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadExcel(filters = {}) {
  const q = buildQuery(filters);
  const res = await authFetch(`/reports/export/excel?${q}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `eco-cart-sales-report-${new Date().toISOString().split('T')[0]}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function getNotifications(page = 1) {
  const res = await authFetch(`/notifications?page=${page}`);
  return res.json();
}

export async function markNotificationRead(id) {
  const token = getToken();
  await fetch(`${BASE_URL}/notifications/${id}/read`, {
    method: 'PATCH',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
}
