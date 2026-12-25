const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "");
const API_BASE_URL = configuredBaseUrl
  ? /\/api\/v1$/i.test(configuredBaseUrl)
    ? configuredBaseUrl
    : `${configuredBaseUrl}/api/v1`
  : "";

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

async function request(path, { accessToken, headers = {}, ...options } = {}) {
  if (!API_BASE_URL) {
    throw new Error("VITE_API_BASE_URL is not configured.");
  }
  if (!accessToken) {
    throw new Error(
      "Authentication is not ready. Sign in after KAN-1 provides a JWT."
    );
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
  });

  const responseText = await response.text();
  let body = null;
  if (responseText) {
    try {
      body = JSON.parse(responseText);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    throw new ApiError(getErrorMessage(body, response.status), response.status);
  }

  return body;
}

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
  submitCheckout(accessToken, idempotencyKey, checkout) {
    return request("/checkout", {
      accessToken,
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(checkout),
    });
  },
  verifyPayment(accessToken, merchantReference) {
    return request(
      `/payments/${encodeURIComponent(merchantReference)}/verify`,
      { accessToken, method: "POST" }
    );
  },
};
