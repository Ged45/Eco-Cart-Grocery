import { createContext, useContext, useEffect, useRef, useState } from "react";
import { accountStateKey, useAuth } from "./AuthContext";

const CartContext = createContext();

export const useCart = () => useContext(CartContext);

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

export const CartProvider = ({ children }) => {
  const { user } = useAuth();
  const accountId = user?.accountId ?? null;

  const [cartItems, setCartItems] = useState([]);
  const [favoriteItems, setFavoriteItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const loadedForAccount = useRef(null);

  // Reset private state whenever the signed-in account changes. Logging out
  // clears it entirely, and each email only ever sees its own snapshot.
  useEffect(() => {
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
  }, [accountId]);

  // Persist per-account snapshots so each simulated account keeps its own
  // cart, favorites, and order history across reloads.
  useEffect(() => {
    if (!accountId || loadedForAccount.current !== accountId) return;
    try {
      localStorage.setItem(
        accountStateKey(accountId),
        JSON.stringify({ cartItems, favoriteItems, orders }),
      );
    } catch {
      // localStorage can be unavailable; simulated state stays in memory.
    }
  }, [accountId, cartItems, favoriteItems, orders]);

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
      if (exists) {
        return prev.filter((item) => item.id !== product.id);
      }
      return [...prev, product];
    });
  };

  const removeFavorite = (id) => {
    setFavoriteItems((prev) => prev.filter((item) => item.id !== id));
  };

  const isFavorite = (id) => favoriteItems.some((item) => item.id === id);

  const placeOrder = () => {
    if (cartItems.length === 0) return null;

    const total = cartItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );
    const newOrder = {
      id: Date.now().toString(),
      date: new Date().toLocaleDateString("en-US", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }),
      total: Number(total.toFixed(2)),
      status: "Processing",
      items: cartItems,
      itemCount: cartItems.reduce((sum, item) => sum + item.quantity, 0),
    };

    setOrders((prev) => [newOrder, ...prev]);
    clearCart();
    return newOrder;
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
        totalItems,
        isCartOpen,
        setIsCartOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};
