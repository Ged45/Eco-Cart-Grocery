import { createContext, useContext, useEffect, useRef, useState } from "react";
import { accountStateKey, useAuth } from "./AuthContext";

const CartContext = createContext();

export const useCart = () => useContext(CartContext);

// Legacy mock id → real Neon UUID, populated from the live seed.
// When the auth module lands and products are served from the API, this
// map is replaced by the productId already on each cart item.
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

const readAccountState = (accountId) => {
  try {
    const saved = JSON.parse(localStorage.getItem(accountStateKey(accountId)));
    return {
      cartItems: Array.isArray(saved?.cartItems) ? saved.cartItems : [],
      favoriteItems: Array.isArray(saved?.favoriteItems)
        ? saved.favoriteItems
        : [],
      orders: Array.isArray(saved?.orders) ? saved.orders : [],
    };
  } catch {
    return { cartItems: [], favoriteItems: [], orders: [] };
  }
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
      cartItems.find((c) => PRODUCT_UUID_MAP[String(c.id)] === i.productId)
        ?.image ?? null,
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
  const { user } = useAuth();
  const accountId = user?.accountId ?? null;
  // Admins have no personal cart or order history — never load account state.
  const isAdmin = user?.role === "ADMIN";

  const [cartItems, setCartItems] = useState([]);
  const [favoriteItems, setFavoriteItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const loadedForAccount = useRef(null);

  useEffect(() => {
    // Admin accounts have no personal cart — always clear and skip loading.
    if (isAdmin) {
      loadedForAccount.current = null;
      setCartItems([]);
      setFavoriteItems([]);
      setOrders([]);
      return;
    }
    loadedForAccount.current = accountId;
    if (!accountId) {
      setCartItems([]);
      setFavoriteItems([]);
      setOrders([]);
      return;
    }
    const saved = readAccountState(accountId);
    setCartItems(saved.cartItems);
    setFavoriteItems(saved.favoriteItems);
    setOrders(saved.orders);
  }, [accountId, isAdmin]);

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
  }, [user?.userId, isAdmin]);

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

  const addToCart = (product, quantity) => {
    setCartItems((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + quantity }
            : item,
        );
      }
      return [...prev, { ...product, quantity }];
    });
  };

  const updateQuantity = (id, amount) => {
    setCartItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, quantity: Math.max(1, item.quantity + amount) }
          : item,
      ),
    );
  };

  const removeItem = (id) => {
    setCartItems((prev) => prev.filter((item) => item.id !== id));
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

  // placeOrder attempts the real API first, falls back to local simulation.
  // Returns { order, source: 'api' | 'local', error? }.
  const placeOrder = async ({ shippingAddress, idempotencyKey } = {}) => {
    if (cartItems.length === 0) return null;

    const snapshot = [...cartItems];

    // Attempt the backend when the user has a real UUID and all cart items
    // have a known seed mapping.
    const userId = user?.userId; // stable UUID derived from email; synced to Neon on login
    const idempKey = idempotencyKey ?? `local-${Date.now()}`;
    const apiItems = snapshot
      .map((item) => ({
        productId: PRODUCT_UUID_MAP[String(item.id)],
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
    setCartItems([]);
    setIsCartOpen(false);
  };

  const totalItems = cartItems.reduce((acc, item) => acc + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        updateQuantity,
        removeItem,
        favoriteItems,
        toggleFavorite,
        removeFavorite,
        isFavorite,
        orders,
        placeOrder,
        cancelOrder,
        totalItems,
        isCartOpen,
        setIsCartOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};
