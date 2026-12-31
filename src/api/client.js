const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");
const API_BASE_URL = configuredBaseUrl
  ? /\/api\/v1$/i.test(configuredBaseUrl)
    ? configuredBaseUrl
    : `${configuredBaseUrl}/api/v1`
  : "/api/v1";

export { API_BASE_URL };

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function getErrorMessage(body, status) {
  if (Array.isArray(body?.message)) return body.message.join(", ");
  if (typeof body?.message === "string") return body.message;
  return `Request failed (${status}).`;
}

function readStoredSession() {
  try {
    return JSON.parse(localStorage.getItem("ecocart.session"));
  } catch {
    return null;
  }
}

let refreshInFlight = null;

async function refreshStoredAccessToken() {
  const session = readStoredSession();
  if (!session?.refreshToken) return null;
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json();
        const next = {
          ...session,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken ?? session.refreshToken,
        };
        localStorage.setItem("ecocart.session", JSON.stringify(next));
        window.dispatchEvent(
          new CustomEvent("eco-cart:tokens-refreshed", {
            detail: next.accessToken,
          })
        );
        return data.accessToken;
      })
      .catch(() => null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

async function parseBody(response) {
  const responseText = await response.text();
  if (!responseText) return null;
  try {
    return JSON.parse(responseText);
  } catch {
    return null;
  }
}

async function request(
  path,
  { accessToken, auth = true, headers = {}, retry = true, ...options } = {}
) {
  let token = accessToken;
  if (auth && !token) {
    throw new Error("Please sign in to continue.");
  }

  const send = () =>
    fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
    });

  let response = await send();
  if (response.status === 401 && auth && retry && !path.startsWith("/auth/")) {
    const refreshed = await refreshStoredAccessToken();
    if (refreshed) {
      token = refreshed;
      response = await send();
    }
  }

  const body = await parseBody(response);
  if (!response.ok) {
    throw new ApiError(getErrorMessage(body, response.status), response.status);
  }
  return body;
}

async function requestBlob(path, { accessToken, headers = {} } = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      Accept: "*/*",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
  });
  if (!response.ok) {
    const body = await parseBody(response);
    throw new ApiError(getErrorMessage(body, response.status), response.status);
  }
  return response.blob();
}

function toQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  });
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const authApi = {
  register(payload) {
    return request("/auth/register", {
      auth: false,
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  verifyEmail(token) {
    return request("/auth/verify-email", {
      auth: false,
      method: "POST",
      body: JSON.stringify({ token }),
    });
  },
  resendVerification(email) {
    return request("/auth/resend-verification", {
      auth: false,
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },
  login(payload) {
    return request("/auth/login", {
      auth: false,
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  refresh(refreshToken) {
    return request("/auth/refresh", {
      auth: false,
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
  },
  logout() {
    return request("/auth/logout", { auth: false, method: "POST" });
  },
  me(accessToken) {
    return request("/auth/me", { accessToken });
  },
  updateMe(accessToken, payload) {
    return request("/auth/me", {
      accessToken,
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};

export const cartApi = {
  getCart(accessToken) {
    return request("/cart", { accessToken });
  },
  getQuote(accessToken) {
    return request("/cart/quote", { accessToken });
  },
  addItem(accessToken, productId, quantity) {
    return request("/cart/items", {
      accessToken,
      method: "POST",
      body: JSON.stringify({ productId, quantity }),
    });
  },
  updateItem(accessToken, itemId, quantity) {
    return request(`/cart/items/${encodeURIComponent(itemId)}`, {
      accessToken,
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    });
  },
  removeItem(accessToken, itemId) {
    return request(`/cart/items/${encodeURIComponent(itemId)}`, {
      accessToken,
      method: "DELETE",
    });
  },
  getPendingCheckout(accessToken) {
    return request("/checkout/pending", { accessToken });
  },
  submitCheckout(accessToken, idempotencyKey, checkout) {
    return request("/checkout", {
      accessToken,
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(checkout),
    });
  },
  verifyPayment(accessToken, merchantReference, scenario) {
    return request(
      `/payments/${encodeURIComponent(merchantReference)}/verify${toQuery({ scenario })}`,
      { accessToken, method: "POST" }
    );
  },
};

export const ordersApi = {
  list(accessToken, params = {}) {
    return request(`/orders${toQuery(params)}`, { accessToken });
  },
  get(accessToken, id) {
    return request(`/orders/${encodeURIComponent(id)}`, { accessToken });
  },
  cancel(accessToken, id) {
    return request(`/orders/${encodeURIComponent(id)}/cancel`, {
      accessToken,
      method: "POST",
    });
  },
  statusHistory(accessToken, id) {
    return request(`/orders/${encodeURIComponent(id)}/status-history`, {
      accessToken,
    });
  },
};

export const notificationsApi = {
  list(accessToken, page = 1, limit = 20) {
    return request(`/notifications${toQuery({ page, limit })}`, { accessToken });
  },
  markRead(accessToken, id) {
    return request(`/notifications/${encodeURIComponent(id)}/read`, {
      accessToken,
      method: "PATCH",
    });
  },
  markAllRead(accessToken) {
    return request("/notifications/read-all", {
      accessToken,
      method: "POST",
    });
  },
};

export const adminApi = {
  listUsers(accessToken) {
    return request("/admin/users", { accessToken });
  },
  updateUser(accessToken, id, payload) {
    return request(`/admin/users/${encodeURIComponent(id)}`, {
      accessToken,
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  deleteUser(accessToken, id) {
    return request(`/admin/users/${encodeURIComponent(id)}`, {
      accessToken,
      method: "DELETE",
    });
  },
  createProduct(accessToken, payload) {
    return request("/products", {
      accessToken,
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  updateProduct(accessToken, id, payload) {
    return request(`/products/${encodeURIComponent(id)}`, {
      accessToken,
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  deleteProduct(accessToken, id) {
    return request(`/products/${encodeURIComponent(id)}`, {
      accessToken,
      method: "DELETE",
    });
  },
  adjustStock(accessToken, id, delta, reason) {
    return request(`/products/${encodeURIComponent(id)}/stock`, {
      accessToken,
      method: "PATCH",
      body: JSON.stringify({ delta, reason }),
    });
  },
  createCategory(accessToken, payload) {
    return request("/categories", {
      accessToken,
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  updateCategory(accessToken, id, payload) {
    return request(`/categories/${encodeURIComponent(id)}`, {
      accessToken,
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  deleteCategory(accessToken, id) {
    return request(`/categories/${encodeURIComponent(id)}`, {
      accessToken,
      method: "DELETE",
    });
  },
  listNotifications(accessToken, page = 1) {
    return request(`/admin/notifications${toQuery({ page })}`, { accessToken });
  },
  retryNotification(accessToken, id) {
    return request(
      `/admin/notifications/${encodeURIComponent(id)}/retry-email`,
      { accessToken, method: "POST" }
    );
  },
  processOutbox(accessToken) {
    return request("/admin/notifications/process-outbox", {
      accessToken,
      method: "POST",
    });
  },
};

export const reportsApi = {
  summary(accessToken, filters = {}) {
    return request(`/reports/summary${toQuery(filters)}`, { accessToken });
  },
  salesByProduct(accessToken, filters = {}) {
    return request(`/reports/sales-by-product${toQuery(filters)}`, {
      accessToken,
    });
  },
  salesByCategory(accessToken, filters = {}) {
    return request(`/reports/sales-by-category${toQuery(filters)}`, {
      accessToken,
    });
  },
  orders(accessToken, filters = {}) {
    return request(`/reports/orders${toQuery(filters)}`, { accessToken });
  },
  payments(accessToken, filters = {}) {
    return request(`/reports/payments${toQuery(filters)}`, { accessToken });
  },
  downloadPdf(accessToken, filters = {}) {
    return requestBlob(`/reports/export/pdf${toQuery(filters)}`, {
      accessToken,
    });
  },
  downloadExcel(accessToken, filters = {}) {
    return requestBlob(`/reports/export/excel${toQuery(filters)}`, {
      accessToken,
    });
  },
};

// Public catalogue helpers used by the existing shop pages.
export async function fetchPublicJson(path) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }
  return response.json();
}
