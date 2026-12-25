import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext";

function Checkout() {
  const [step, setStep] = useState(1);
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [isPlacing, setIsPlacing] = useState(false);
  const [placeError, setPlaceError] = useState(null);
  const navigate = useNavigate();
  const { cartItems, placeOrder } = useCart();

  // Shipping values are lifted here so the Review step and handlePlaceOrder
  // can access them without prop-drilling through every step component.
  const [shippingForm, setShippingForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    zip: "",
  });

  // Stable idempotency key for this checkout session — regenerated only
  // when the component mounts, not on every render, so a double-click on
  // "Place Order" cannot create two separate orders.
  const idempotencyKey = useRef(
    `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );

  const handlePlaceOrder = async () => {
    if (cartItems.length === 0 || isPlacing) return;
    setIsPlacing(true);
    setPlaceError(null);

    const shippingAddress = {
      fullName: shippingForm.name,
      email: shippingForm.email,
      phone: shippingForm.phone,
      addressLine: shippingForm.address,
      city: shippingForm.city,
      state: shippingForm.state,
      zip: shippingForm.zip,
    };

    const result = await placeOrder({
      shippingAddress,
      idempotencyKey: idempotencyKey.current,
    });

    setIsPlacing(false);

    if (!result) {
      setPlaceError("Your cart is empty.");
      return;
    }

    setOrderPlaced(true);
  };

  useEffect(() => {
    if (!orderPlaced) return;
    const timer = setTimeout(() => {
      navigate("/account?tab=orders");
    }, 1800);
    return () => clearTimeout(timer);
  }, [orderPlaced, navigate]);

  useEffect(() => {
    if (cartItems.length === 0 && !orderPlaced) {
      navigate("/cart");
    }
  }, [cartItems.length, orderPlaced, navigate]);

  const subtotal = cartItems.reduce(
    (sum, item) => sum + (item?.price ?? 0) * (item?.quantity ?? 0),
    0,
  );
  const shipping = subtotal > 50 ? 0 : 5.99;
  const tax = subtotal * 0.08;
  const total = subtotal + shipping + tax;

  return (
    <div className="min-h-screen bg-gray-100 px-4 sm:px-6 lg:px-10 py-6 sm:py-10">
      <div className="w-full max-w-6xl mx-auto">
        <p
          className="text-gray-500 cursor-pointer mb-2 hover:text-gray-700 text-sm sm:text-base"
          onClick={() => navigate("/cart")}
        >
          ← Back to Cart
        </p>

        <h1 className="text-2xl sm:text-3xl font-semibold mb-6">Checkout</h1>

        {/* Steps */}
        <div className="flex flex-wrap justify-center gap-6 sm:gap-10 mb-6">
          <Step label="Shipping" active={step === 1} done={step > 1} />
          <Step label="Payment" active={step === 2} done={step > 2} />
          <Step label="Review" active={step === 3} done={false} />
        </div>

        {/* Error banner */}
        {placeError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {placeError}
          </div>
        )}

        {/* Main */}
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Left */}
          <div className="flex-[3]">
            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div key="shipping" {...animation}>
                  <Shipping
                    form={shippingForm}
                    onChange={setShippingForm}
                    onNext={() => setStep(2)}
                  />
                </motion.div>
              )}

              {step === 2 && (
                <motion.div key="payment" {...animation}>
                  <Payment
                    onNext={() => setStep(3)}
                    onBack={() => setStep(1)}
                  />
                </motion.div>
              )}

              {step === 3 && (
                <motion.div key="review" {...animation}>
                  <Review
                    shippingForm={shippingForm}
                    isPlacing={isPlacing}
                    onBack={() => setStep(2)}
                    onPlaceOrder={handlePlaceOrder}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Right — Order Summary */}
          <div className="flex-1 bg-white p-4 sm:p-5 rounded-xl shadow-sm">
            <h3 className="font-semibold mb-4">Order Summary</h3>

            <div className="space-y-3 mb-4">
              {cartItems.map((item) => (
                <div key={item.id} className="flex gap-3 items-center">
                  <img
                    src={item.image}
                    alt={item.name}
                    className="w-10 h-10 sm:w-12 sm:h-12 rounded object-cover"
                  />
                  <div className="flex-1">
                    <p className="font-medium text-sm">{item.name}</p>
                    <small className="text-gray-500">
                      Qty: {item.quantity}
                    </small>
                  </div>
                  <p className="font-medium text-sm">
                    ${(item.price * item.quantity).toFixed(2)}
                  </p>
                </div>
              ))}
            </div>

            <hr className="my-4" />

            <div className="space-y-2 text-sm sm:text-base">
              <p>Subtotal: ${subtotal.toFixed(2)}</p>
              <p>
                Shipping:{" "}
                {shipping === 0 ? (
                  <span className="text-green-600">Free</span>
                ) : (
                  `$${shipping.toFixed(2)}`
                )}
              </p>
              <p>Tax (8%): ${tax.toFixed(2)}</p>
              <h4 className="font-semibold mt-2">
                Total:{" "}
                <span className="text-green-600">${total.toFixed(2)}</span>
              </h4>
            </div>
          </div>
        </div>
      </div>

      {/* Success modal */}
      {orderPlaced && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="max-w-sm w-full bg-white rounded-3xl p-6 text-center shadow-2xl">
            <div className="w-14 h-14 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-7 h-7 text-green-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-green-700 mb-2">
              Order Placed!
            </h2>
            <p className="text-gray-600 mb-4 text-sm sm:text-base">
              Your order was placed successfully.
            </p>
            <p className="text-sm text-gray-500">Redirecting to your orders…</p>
          </div>
        </div>
      )}

      {/* Placing spinner overlay */}
      {isPlacing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
          <div className="bg-white rounded-2xl p-6 text-center shadow-xl">
            <div className="w-10 h-10 border-4 border-green-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-gray-700 font-medium">Placing your order…</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Step indicator ── */
function Step({ label, active, done }) {
  return (
    <div className="flex items-center gap-2">
      <motion.div
        className="w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-xs font-bold text-white"
        animate={{
          backgroundColor: done ? "#16a34a" : active ? "#16a34a" : "#ddd",
          scale: active ? 1.2 : 1,
        }}
      >
        {done && "✓"}
      </motion.div>
      <span
        className={`text-sm sm:text-base ${
          active || done ? "text-green-600" : "text-gray-400"
        }`}
      >
        {label}
      </span>
    </div>
  );
}

/* ── Shipping ── */
function Shipping({ form, onChange, onNext }) {
  const [errors, setErrors] = useState({});

  const handleChange = (e) =>
    onChange((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const validate = () => {
    const e = {};
    if (!form.name) e.name = "Required";
    if (!form.email) e.email = "Required";
    if (!form.phone) e.phone = "Required";
    if (!form.address) e.address = "Required";
    if (!form.city) e.city = "Required";
    if (!form.state) e.state = "Required";
    if (!form.zip) e.zip = "Required";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  return (
    <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm space-y-4">
      <h3 className="font-semibold">Shipping Information</h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field
          name="name"
          placeholder="Full Name"
          value={form.name}
          onChange={handleChange}
          error={errors.name}
        />
        <Field
          name="email"
          placeholder="Email"
          value={form.email}
          onChange={handleChange}
          error={errors.email}
        />
      </div>

      <Field
        name="phone"
        placeholder="Phone Number"
        value={form.phone}
        onChange={handleChange}
        error={errors.phone}
      />
      <Field
        name="address"
        placeholder="Street Address"
        value={form.address}
        onChange={handleChange}
        error={errors.address}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field
          name="city"
          placeholder="City"
          value={form.city}
          onChange={handleChange}
          error={errors.city}
        />
        <Field
          name="state"
          placeholder="State"
          value={form.state}
          onChange={handleChange}
          error={errors.state}
        />
        <Field
          name="zip"
          placeholder="ZIP Code"
          value={form.zip}
          onChange={handleChange}
          error={errors.zip}
        />
      </div>

      <button
        className="w-full bg-green-600 text-white py-3 rounded-lg hover:bg-green-700 transition-colors"
        onClick={() => validate() && onNext()}
      >
        Continue to Payment →
      </button>
    </div>
  );
}

/* ── Payment ── */
function Payment({ onNext, onBack }) {
  const [form, setForm] = useState({
    card: "",
    cardName: "",
    expiry: "",
    cvv: "",
  });

  const handleChange = (e) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  return (
    <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm space-y-4">
      <h3 className="font-semibold">Payment Information</h3>

      <Field
        name="card"
        placeholder="Card Number"
        value={form.card}
        onChange={handleChange}
        maxLength={19}
      />
      <Field
        name="cardName"
        placeholder="Cardholder Name"
        value={form.cardName}
        onChange={handleChange}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field
          name="expiry"
          placeholder="MM/YY"
          value={form.expiry}
          onChange={handleChange}
          maxLength={5}
        />
        <Field
          name="cvv"
          placeholder="CVV"
          value={form.cvv}
          onChange={handleChange}
          maxLength={4}
        />
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          className="flex-1 border rounded-lg py-3 hover:bg-gray-50 transition-colors"
          onClick={onBack}
        >
          Back
        </button>
        <button
          className="flex-1 bg-green-600 text-white py-3 rounded-lg hover:bg-green-700 transition-colors"
          onClick={onNext}
        >
          Review Order →
        </button>
      </div>
    </div>
  );
}

/* ── Review ── */
function Review({ shippingForm, isPlacing, onBack, onPlaceOrder }) {
  return (
    <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm space-y-4">
      <h3 className="font-semibold">Review Order</h3>

      {/* Shipping summary */}
      <div className="bg-gray-50 rounded-lg p-4 text-sm space-y-1">
        <p className="font-medium text-gray-700 mb-2">Shipping to</p>
        <p>{shippingForm.name}</p>
        <p>{shippingForm.address}</p>
        <p>
          {shippingForm.city}
          {shippingForm.city && shippingForm.state ? ", " : ""}
          {shippingForm.state} {shippingForm.zip}
        </p>
        {shippingForm.phone && (
          <p className="text-gray-500">{shippingForm.phone}</p>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          className="flex-1 border rounded-lg py-3 hover:bg-gray-50 transition-colors"
          onClick={onBack}
          disabled={isPlacing}
        >
          Back
        </button>
        <button
          className="flex-1 bg-green-600 text-white py-3 rounded-lg hover:bg-green-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          onClick={onPlaceOrder}
          disabled={isPlacing}
        >
          {isPlacing ? "Placing…" : "Place Order ✓"}
        </button>
      </div>
    </div>
  );
}

/* ── Field ── */
function Field({ name, placeholder, value, onChange, error, maxLength }) {
  return (
    <div>
      <input
        name={name}
        placeholder={placeholder}
        value={value ?? ""}
        onChange={onChange}
        maxLength={maxLength}
        className={`w-full p-3 rounded-lg border ${
          error ? "border-red-500" : "border-gray-200"
        } focus:outline-none focus:ring-2 focus:ring-green-300`}
      />
      {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
    </div>
  );
}

const animation = {
  initial: { opacity: 0, x: 60 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -60 },
};

export default Checkout;
