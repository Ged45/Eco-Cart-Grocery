import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { cartApi } from "../api/client";
import { useAuth } from "./AuthContext";

const CartContext = createContext();

export const useCart = () => useContext(CartContext);

export const CartProvider = ({ children }) => {
  const { accessToken } = useAuth();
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
      cartItemsRef.current = [];
      setCartItems([]);
      setQuote(null);
      setCartError("");
      return false;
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
  }, [accessToken, applyCart]);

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
    }
  }, [accessToken, refreshCart]);

  const runMutation = async (operation) => {
    if (!accessToken) {
      const error = "Authentication is not ready. Sign in after KAN-1 provides a JWT.";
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

  const addToCart = (product, quantity) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(product.id)) {
      const error =
        "This product does not have a catalogue UUID. Connect the product catalogue before adding it to the server cart.";
      setCartError(error);
      return Promise.resolve({ ok: false, error });
    }
    return runMutation((token) => cartApi.addItem(token, product.id, quantity));
  };

  const updateQuantity = (itemId, amount) => {
    const item = cartItemsRef.current.find((entry) => entry.id === itemId);
    if (!item || mutationInProgressRef.current) return Promise.resolve({ ok: false });
    const quantity = item.quantity + amount;
    if (quantity < 1) return removeItem(itemId);
    return runMutation((token) => cartApi.updateItem(token, itemId, quantity));
  };

  const removeItem = (itemId) =>
    runMutation((token) => cartApi.removeItem(token, itemId));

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

  const recordConfirmedOrder = (order) => {
    const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
    const confirmedOrder = {
      id: order.id,
      date: new Date(order.createdAt).toLocaleDateString("en-US"),
      total: order.totalCents / 100,
      status: order.status,
      items: order.items,
      itemCount,
    };
    setOrders((previous) => [confirmedOrder, ...previous]);
  };

  const visibleCartItems = accessToken ? cartItems : [];
  const totalItems = visibleCartItems.reduce(
    (acc, item) => acc + item.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{
        cartItems: visibleCartItems,
        addToCart,
        updateQuantity,
        removeItem,
        cartAuthenticated: Boolean(accessToken),
        cartLoading,
        cartMutating,
        cartError,
        quote: accessToken ? quote : null,
        refreshCart,
        favoriteItems,
        toggleFavorite,
        removeFavorite,
        isFavorite,
        orders,
        recordConfirmedOrder,
        totalItems,
        isCartOpen,
        setIsCartOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};
