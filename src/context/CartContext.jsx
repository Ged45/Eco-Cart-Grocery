import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { cartApi } from "../api/client";
import { accountStateKey, useAuth } from "./AuthContext";

const CartContext = createContext();

export const useCart = () => useContext(CartContext);

// Legacy mock id → real Neon UUID, populated from the live seed.
const PRODUCT_UUID_MAP = {
  1: "4d56d630-98f2-4085-9c92-63c2a4245237",
  2: "cd8028b9-0880-49ec-9618-f21c0765fa2d",
  3: "45466565-89ec-4439-a6e8-fb0f511cd148",
  4: "93a3d0ae-7d7c-4fab-8c50-72a2bd15997f",
  5: "c3b95973-be04-4b87-94cf-dd959a3dee87",
  6: "1a5772d7-2d51-4047-9f54-d02df9a89395",
  7: "36fe27a2-a0f0-4973-94fc-c5b6b1c2a146",
  8: "1ee25214-bb55-4061-b43f-5d6c9cb3e7ac",
  9: "2c006e69-185a-4496-913e-6b18ea37c2df",
  10: "29fcace4-a61c-4ff9-80a5-34942ba2a28d",
  11: "d4331041-898c-499e-9061-c1687ecb9927",
  12: "7678c4ff-9061-4017-85bd-4adf0d903035",
  13: "6b7b5c6d-7112-4dc9-9d71-3f1820e1cf45",
  14: "74e904e6-3ab9-488f-877b-01d6da499195",
  15: "28d8ec11-6a30-4c71-8c32-2a1c50569c0d",
  16: "1a6d467e-b40f-4bbc-84bb-fe65b45116ff",
  17: "cd92bf62-03f3-4f88-b11a-9ac029096309",
  18: "70a92e27-ea8d-4e5a-8ca9-d85e006d9979",
  19: "852a405d-b3c9-4e4a-8996-6bae6c299ae9",
  20: "0e93e85b-cffe-4f1d-86f5-47c2ad0b0d95",
};

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api/v1";

const PRODUCT_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Resolve a product UUID from server items, catalogue items, or legacy mock ids.
const resolveProductId = (item) => {
  if (PRODUCT_ID_RE.test(String(item?.productId ?? ""))) return item.productId;
  if (PRODUCT_ID_RE.test(String(item?.id ?? ""))) return String(item.id);
  return PRODUCT_UUID_MAP[String(item?.id)];
};

const normaliseLocalCartItem = (item) => ({
  ...item,
  productId: item.productId ?? resolveProductId(item) ?? String(item.id),
  available: item.available !== false,
});

const readAccountState = (accountId) => {
  try {
    const saved = JSON.parse(localStorage.getItem(accountStateKey(accountId)));
    return {
      cartItems: Array.isArray(saved?.cartItems)
        ? saved.cartItems.map(normaliseLocalCartItem)
        : [],
      favoriteItems: Array.isArray(saved?.favoriteItems)
        ? saved.favoriteItems
        : [],
      orders: Array.isArray(saved?.orders) ? saved.orders : [],
    };
  } catch {
    return { cartItems: [], favoriteItems: [], orders: [] };
  }
};

const buildLocalQuote = (items) => {
  if (items.length === 0) return null;
  const lines = items.map((item) => {
    const unitPriceCents = Math.round((item.price ?? 0) * 100);
    const quantity = item.quantity ?? 0;
    return {
      itemId: item.id,
      unitPriceCents,
      quantity,
      lineTotalCents: unitPriceCents * quantity,
      available: item.available !== false,
    };
  });
  const subtotalCents = lines.reduce(
    (sum, line) => sum + (line.available ? line.lineTotalCents : 0),
    0,
  );
  const shippingCents = subtotalCents > 5000 ? 0 : 599;
  const taxCents = Math.round(subtotalCents * 0.08);
  return {
    currency: "USD",
    subtotalCents,
    shippingCents,
    taxCents,
    totalCents: subtotalCents + shippingCents + taxCents,
    lines,
  };
};

// Normalise a backend order response into the local display shape.
const normaliseApiOrder = (apiOrder, cartItems) => ({
  id: apiOrder.id,
  source: "api",
  date: new Date(apiOrder.createdAt).toLocaleDateString("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }),
  total: apiOrder.totalCents / 100,
  subtotal: apiOrder.subtotalCents / 100,
  shipping: apiOrder.shippingCents / 100,
  tax: apiOrder.taxCents / 100,
  status: apiOrder.status,
  itemCount: apiOrder.items.reduce((s, i) => s + i.quantity, 0),
  items: apiOrder.items.map((i) => ({
    id: i.productId,
    name: i.productName,
    unit: i.unit,
    price: i.unitPriceCents / 100,
    quantity: i.quantity,
    image:
      cartItems.find((c) => resolveProductId(c) === i.productId)?.image ?? null,
  })),
});

// Normalise a locally-simulated order into the same shape.
const normaliseLocalOrder = (cartItems) => {
  const subtotal = cartItems.reduce((s, i) => s + i.price * i.quantity, 0);
  const shipping = subtotal > 50 ? 0 : 5.99;
  const tax = subtotal * 0.08;
  return {
    id: Date.now().toString(),
    source: "local",
    date: new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }),
    total: Number((subtotal + shipping + tax).toFixed(2)),
    subtotal: Number(subtotal.toFixed(2)),
    shipping: Number(shipping.toFixed(2)),
    tax: Number(tax.toFixed(2)),
    status: "Processing",
    itemCount: cartItems.reduce((s, i) => s + i.quantity, 0),
    items: cartItems.map((i) => ({
      id: String(i.id),
      name: i.name,
      unit: i.unit ?? "",
      price: i.price,
      quantity: i.quantity,
      image: i.image ?? null,
    })),
  };
};

export const CartProvider = ({ children }) => {
  const { user, accessToken } = useAuth();
  const accountId = user?.accountId ?? null;
  // Admins have no personal cart or order history — never load account state.
  const isAdmin = user?.role === "ADMIN";

  const [cartItems, setCartItems] = useState([]);
  const [favoriteItems, setFavoriteItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [quote, setQuote] = useState(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartMutating, setCartMutating] = useState(false);
  const [cartError, setCartError] = useState("");
  const cartItemsRef = useRef([]);
  const requestIdRef = useRef(0);
  const mutationInProgressRef = useRef(false);
  const accessTokenRef = useRef(accessToken);
  const loadedForAccount = useRef(null);

  const applyCart = useCallback((response) => {
    const items = response.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      name: item.name,
      category: item.category || "",
      unit: item.unit,
      image: item.imageUrl || "",
      price: item.unitPriceCents / 100,
      quantity: item.quantity,
      available: item.available,
    }));
    cartItemsRef.current = items;
    setCartItems(items);
  }, []);

  const refreshCart = useCallback(async () => {
    if (!accessToken) {
      requestIdRef.current += 1;
      setCartLoading(false);
      setCartMutating(false);
      setCartError("");
      setQuote(null);
      if (accountId && !isAdmin) {
        const saved = readAccountState(accountId);
        cartItemsRef.current = saved.cartItems;
        setCartItems(saved.cartItems);
        setFavoriteItems(saved.favoriteItems);
        setOrders(saved.orders);
      } else {
        cartItemsRef.current = [];
        setCartItems([]);
        setFavoriteItems([]);
        setOrders([]);
      }
      return true;
    }

    const requestId = ++requestIdRef.current;
    setCartLoading(true);
    setCartError("");
    try {
      const [cart, currentQuote] = await Promise.all([
        cartApi.getCart(accessToken),
        cartApi.getQuote(accessToken),
      ]);
      if (
        requestId !== requestIdRef.current ||
        accessTokenRef.current !== accessToken
      ) {
        return false;
      }
      applyCart(cart);
      setQuote(currentQuote);
      return true;
    } catch (error) {
      if (
        requestId === requestIdRef.current &&
        accessTokenRef.current === accessToken
      ) {
        setCartError(error.message || "Unable to load your cart.");
      }
      return false;
    } finally {
      if (requestId === requestIdRef.current) setCartLoading(false);
    }
  }, [accessToken, applyCart, accountId, isAdmin]);

  useEffect(() => {
    const handleSessionChange = (event) => {
      accessTokenRef.current = event.detail;
      requestIdRef.current += 1;
      cartItemsRef.current = [];
      setCartItems([]);
      setQuote(null);
      setOrders([]);
      setCartError("");
      setCartLoading(false);
      mutationInProgressRef.current = false;
      setCartMutating(false);
    };
    window.addEventListener("eco-cart:session-change", handleSessionChange);
    return () =>
      window.removeEventListener("eco-cart:session-change", handleSessionChange);
  }, []);

  useEffect(() => {
    if (accessToken) {
      accessTokenRef.current = accessToken;
      Promise.resolve().then(refreshCart);
    } else {
      accessTokenRef.current = null;
      requestIdRef.current += 1;
      setQuote(null);
      setCartLoading(false);
      setCartMutating(false);
      setCartError("");
      mutationInProgressRef.current = false;
      setCartMutating(false);
    }
  }, [accessToken, refreshCart]);

  useEffect(() => {
    // Admin accounts have no personal cart — always clear and skip loading.
    if (isAdmin) {
      loadedForAccount.current = null;
      cartItemsRef.current = [];
      setCartItems([]);
      setFavoriteItems([]);
      setOrders([]);
      return;
    }
    loadedForAccount.current = accountId;
    if (!accountId) {
      cartItemsRef.current = [];
      setCartItems([]);
      setFavoriteItems([]);
      setOrders([]);
      return;
    }
    const saved = readAccountState(accountId);
    // Server-backed carts load through refreshCart when an access token exists.
    if (!accessToken) {
      cartItemsRef.current = saved.cartItems;
      setCartItems(saved.cartItems);
    }
    setFavoriteItems(saved.favoriteItems);
    setOrders(saved.orders);
  }, [accountId, isAdmin, accessToken]);

  // Sync the simulated user to Neon so the FK on Order is satisfied when
  // a checkout is placed. Runs once per user session. No-op for admins.
  useEffect(() => {
    if (!user?.userId || isAdmin) return;
    fetch(`${API_BASE}/auth/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: user.userId,
        email: user.email,
        fullName: user.fullName ?? user.email,
      }),
    }).catch(() => {
      // Backend unavailable — order will fall back to local simulation.
    });
  }, [user?.userId, isAdmin, user?.email, user?.fullName]);

  useEffect(() => {
    // Never persist state for admin accounts.
    if (isAdmin || !accountId || loadedForAccount.current !== accountId) return;
    try {
      localStorage.setItem(
        accountStateKey(accountId),
        JSON.stringify({ cartItems, favoriteItems, orders }),
      );
    } catch {
      // localStorage unavailable; state lives in memory only.
    }
  }, [accountId, isAdmin, cartItems, favoriteItems, orders]);

  const runMutation = async (operation) => {
    if (!accessToken) {
      const error = "Sign in to update your cart.";
      setCartError(error);
      return { ok: false, error };
    }
    if (mutationInProgressRef.current) return { ok: false };

    mutationInProgressRef.current = true;
    setCartMutating(true);
    setCartError("");
    try {
      const response = await operation(accessToken);
      if (accessTokenRef.current !== accessToken) return { ok: false };
      applyCart(response);
      try {
        const currentQuote = await cartApi.getQuote(accessToken);
        if (accessTokenRef.current === accessToken) setQuote(currentQuote);
      } catch (error) {
        if (accessTokenRef.current === accessToken) {
          setCartError(
            `Cart updated, but the latest quote could not be loaded: ${error.message}`
          );
        }
      }
      return { ok: true };
    } catch (error) {
      const message = error.message || "Unable to update your cart.";
      if (accessTokenRef.current !== accessToken) return { ok: false };
      setCartError(message);
      await refreshCart();
      if (accessTokenRef.current === accessToken) setCartError(message);
      return { ok: false, error: message };
    } finally {
      mutationInProgressRef.current = false;
      setCartMutating(false);
    }
  };

  const addToCart = (product, quantity = 1) => {
    if (accessToken) {
      const productId = resolveProductId(product);
      if (!productId) {
        const error =
          "This product cannot be added to the server cart because it has no catalogue UUID.";
        setCartError(error);
        return Promise.resolve({ ok: false, error });
      }
      return runMutation((token) =>
        cartApi.addItem(token, productId, quantity)
      );
    }
    setCartItems((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + quantity }
            : item,
        );
      }
      return [...prev, normaliseLocalCartItem({ ...product, quantity })];
    });
    return Promise.resolve({ ok: true });
  };

  const removeItem = (itemId) => {
    if (accessToken) {
      return runMutation((token) => cartApi.removeItem(token, itemId));
    }
    setCartItems((prev) => prev.filter((item) => item.id !== itemId));
    return Promise.resolve({ ok: true });
  };

  const updateQuantity = (itemId, amount) => {
    if (accessToken) {
      const item = cartItemsRef.current.find((entry) => entry.id === itemId);
      if (!item || mutationInProgressRef.current) {
        return Promise.resolve({ ok: false });
      }
      const quantity = item.quantity + amount;
      if (quantity < 1) return removeItem(itemId);
      return runMutation((token) =>
        cartApi.updateItem(token, itemId, quantity)
      );
    }
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.id === itemId
            ? { ...item, quantity: item.quantity + amount }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
    return Promise.resolve({ ok: true });
  };

  const toggleFavorite = (product) => {
    setFavoriteItems((prev) => {
      const exists = prev.some((item) => item.id === product.id);
      if (exists) return prev.filter((item) => item.id !== product.id);
      return [...prev, product];
    });
  };

  const removeFavorite = (id) => {
    setFavoriteItems((prev) => prev.filter((item) => item.id !== id));
  };

  const isFavorite = (id) => favoriteItems.some((item) => item.id === id);

  const recordConfirmedOrder = (order) => {
    if (!order || !Array.isArray(order.items)) return;
    const itemCount = order.items.reduce(
      (total, item) => total + (item.quantity ?? 0),
      0
    );
    const confirmedOrder = {
      id: order.id,
      source: "api",
      date: new Date(order.createdAt ?? Date.now()).toLocaleDateString(
        "en-US",
        { year: "numeric", month: "2-digit", day: "2-digit" }
      ),
      total: (order.totalCents ?? 0) / 100,
      subtotal: (order.subtotalCents ?? (order.totalCents ?? 0)) / 100,
      shipping: (order.shippingCents ?? 0) / 100,
      tax: (order.taxCents ?? 0) / 100,
      status: order.status,
      items: order.items.map((item) => ({
        id: item.productId ?? item.id,
        name: item.productName ?? item.name ?? "",
        unit: item.unit ?? "",
        price:
          (item.unitPriceCents ?? Math.round((item.price ?? 0) * 100)) / 100,
        quantity: item.quantity ?? 0,
        image: item.imageUrl ?? item.image ?? null,
      })),
      itemCount,
    };
    setOrders((previous) => [confirmedOrder, ...previous]);
  };

  // placeOrder attempts the real API first, falls back to local simulation.
  // Returns { order, source: 'api' | 'local', error? }.
  const placeOrder = async ({ shippingAddress, idempotencyKey } = {}) => {
    if (cartItems.length === 0) return null;

    const snapshot = [...cartItems];

    // Attempt the backend when the user has a real UUID and all cart items
    // have a known product UUID.
    const userId = user?.userId;
    const idempKey = idempotencyKey ?? `local-${Date.now()}`;
    const apiItems = snapshot
      .map((item) => ({
        productId: resolveProductId(item),
        quantity: item.quantity,
      }))
      .filter((i) => Boolean(i.productId));

    let apiOrder = null;
    let apiError = null;

    if (userId && apiItems.length === snapshot.length && shippingAddress) {
      try {
        const res = await fetch(`${API_BASE}/orders`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-user-id": userId,
            "Idempotency-Key": idempKey,
          },
          body: JSON.stringify({ items: apiItems, shippingAddress }),
        });
        if (res.ok) {
          apiOrder = await res.json();
        } else {
          const body = await res.json().catch(() => ({}));
          apiError = body?.message ?? `HTTP ${res.status}`;
        }
      } catch (err) {
        apiError = err?.message ?? "Network error";
      }
    }

    let newOrder;
    if (apiOrder) {
      newOrder = normaliseApiOrder(apiOrder, snapshot);
    } else {
      newOrder = normaliseLocalOrder(snapshot);
    }

    setOrders((prev) => [newOrder, ...prev]);
    clearCart();
    return { order: newOrder, source: newOrder.source, error: apiError };
  };

  const CANCELLABLE_STATUSES = [
    "Processing",
    "Pending",
    "Pending Payment",
    "PENDING_PAYMENT",
  ];

  const cancelOrder = (orderId) => {
    setOrders((prev) =>
      prev.map((order) =>
        order.id === orderId && CANCELLABLE_STATUSES.includes(order.status)
          ? { ...order, status: "Cancelled" }
          : order,
      ),
    );
  };

  const clearCart = () => {
    cartItemsRef.current = [];
    setCartItems([]);
    setIsCartOpen(false);
    if (accessToken) setQuote(null);
  };

  const effectiveQuote = accessToken ? quote : buildLocalQuote(cartItems);
  const cartAuthenticated = Boolean(
    accessToken || (accountId && !isAdmin),
  );
  const totalItems = cartItems.reduce(
    (acc, item) => acc + (item.quantity ?? 0),
    0
  );

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        updateQuantity,
        removeItem,
        cartAuthenticated,
        cartLoading: accessToken ? cartLoading : false,
        cartMutating: accessToken ? cartMutating : false,
        cartError: accessToken ? cartError : "",
        quote: effectiveQuote,
        refreshCart,
        favoriteItems,
        toggleFavorite,
        removeFavorite,
        isFavorite,
        orders,
        placeOrder,
        cancelOrder,
        recordConfirmedOrder,
        clearCart,
        totalItems,
        isCartOpen,
        setIsCartOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};
