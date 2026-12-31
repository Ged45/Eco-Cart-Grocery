import { X, ShoppingBag, Trash2, Plus, Minus } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Link } from "react-router-dom";
import { formatCents } from "../utils/currency";

export function ShoppingCart({
  isOpen,
  onClose,
  cartItems,
  onUpdateQuantity,
  onRemoveItem,
  isAuthenticated,
  isLoading,
  isMutating,
  error,
  quote,
  onRetry,
}) {
  const itemCount = cartItems.reduce(
    (sum, item) => sum + (item?.quantity ?? 0),
    0
  );
  const hasUnavailableItems = cartItems.some((item) => !item.available);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50 z-40"
          />

          {/* Cart Panel */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="fixed right-0 top-0 h-full w-full max-w-md bg-white shadow-2xl z-50 flex flex-col"
          >
            {/* Header */}
            <div className="p-6 border-b border-gray-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <ShoppingBag className="w-6 h-6 text-green-600" />
                <div>
                  <h2 className="text-xl font-semibold">Your Cart</h2>
                  <p className="text-sm text-gray-500">{itemCount} items</p>
                </div>
              </div>

              <button
                onClick={onClose}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                  <p>{error}</p>
                  {isAuthenticated && (
                    <button
                      onClick={onRetry}
                      className="mt-2 font-semibold underline"
                    >
                      Retry loading cart
                    </button>
                  )}
                  {!isAuthenticated && (
                    <Link to="/login" onClick={onClose} className="mt-2 block font-semibold underline">
                      Sign in
                    </Link>
                  )}
                </div>
              )}

              {isLoading ? (
                <p className="py-8 text-center text-gray-500" role="status">
                  Loading your cart…
                </p>
              ) : cartItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center">
                  <ShoppingBag className="w-16 h-16 text-gray-300 mb-4" />
                  <p className="text-gray-500 mb-2">
                    {isAuthenticated ? "Your cart is empty" : "Sign in to load your cart"}
                  </p>
                  <p className="text-sm text-gray-400">
                    Add some products to get started!
                  </p>
                  {!isAuthenticated && (
                    <Link to="/login" onClick={onClose} className="mt-4 text-green-700 underline">
                      Sign in
                    </Link>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <AnimatePresence>
                    {cartItems.map((item) => (
                      <motion.div
                        key={item.id}
                        layout
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 20 }}
                        className="flex gap-4 bg-gray-50 p-4 rounded-lg"
                      >
                        <img
                          src={item.image}
                          alt={item.name}
                          className="w-20 h-20 object-cover rounded-lg"
                        />

                        <div className="flex-1">
                          <h3 className="font-medium text-gray-900 mb-1">
                            {item.name}
                          </h3>

                          <p className="text-sm text-gray-500 mb-2">
                            ${item.price.toFixed(2)} / {item.unit}
                          </p>

                          <div className="flex items-center gap-2">
                            <button
                              disabled={isMutating}
                              onClick={() => {
                                if (item.quantity === 1) {
                                  onRemoveItem(item.id);
                                } else {
                                  onUpdateQuantity(item.id, -1);
                                }
                              }}
                              className="w-7 h-7 flex items-center justify-center border border-gray-300 rounded hover:bg-white disabled:opacity-50"
                            >
                              <Minus className="w-3 h-3" />
                            </button>

                            <span className="w-8 text-center font-medium">
                              {item.quantity}
                            </span>

                            <button
                              disabled={isMutating}
                              onClick={() => onUpdateQuantity(item.id, 1)}
                              className="w-7 h-7 flex items-center justify-center border border-gray-300 rounded hover:bg-white disabled:opacity-50"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-col items-end justify-between">
                          <button
                            disabled={isMutating}
                            onClick={() => onRemoveItem(item.id)}
                            className="p-2 hover:bg-red-50 rounded-lg group disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4 text-gray-400 group-hover:text-red-500" />
                          </button>

                          <span className="font-semibold text-green-600">
                            {quote?.lines.some((line) => line.itemId === item.id)
                              ? formatCents(
                                  quote.lines.find((line) => line.itemId === item.id).lineTotalCents,
                                  quote.currency
                                )
                              : "—"}
                          </span>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>

            {/* Footer */}
            {cartItems.length > 0 && (
              <div className="border-t border-gray-200 p-6 space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-lg font-medium">Total</span>
                  <span className="text-2xl font-bold text-green-600">
                    {quote ? formatCents(quote.totalCents, quote.currency) : "—"}
                  </span>
                </div>

                {isAuthenticated && !isLoading && !error && quote && !hasUnavailableItems ? (
                  <Link to="/checkout">
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className="w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-lg font-semibold"
                    >
                      Proceed to Checkout
                    </motion.button>
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-lg font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Proceed to Checkout
                  </button>
                )}
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export default ShoppingCart;
