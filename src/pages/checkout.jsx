import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { cartApi } from "../api/client";
import { formatCents } from "../utils/currency";

const initialShipping = (user) => ({
  fullName: user?.fullName || "",
  email: user?.email || "",
  phone: user?.phone || "",
  address: "",
  city: "",
  region: "",
  postalCode: "",
  country: "",
});

function validateShipping(shipping) {
  const errors = {};
  const required = [
    ["fullName", 120],
    ["email", 254],
    ["phone", 32],
    ["address", 200],
    ["city", 100],
    ["region", 100],
    ["postalCode", 32],
    ["country", 100],
  ];

  required.forEach(([field, maxLength]) => {
    const value = shipping[field].trim();
    if (!value) errors[field] = "This field is required.";
    else if (value.length > maxLength) {
      errors[field] = `Must be ${maxLength} characters or fewer.`;
    }
  });
  if (
    shipping.email.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shipping.email.trim())
  ) {
    errors.email = "Enter a valid email address.";
  }
  return errors;
}

function Checkout() {
  const navigate = useNavigate();
  const { accessToken, user } = useAuth();
  const {
    cartItems,
    cartAuthenticated,
    cartLoading,
    cartMutating,
    cartError,
    quote,
    refreshCart,
    recordConfirmedOrder,
    placeOrder,
  } = useCart();
  const [step, setStep] = useState(1);
  const [shipping, setShipping] = useState(() => initialShipping(user));
  const [shippingErrors, setShippingErrors] = useState({});
  const [checkoutError, setCheckoutError] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [checkoutOrder, setCheckoutOrder] = useState(null);
  const [pendingCheckout, setPendingCheckout] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [paymentScenario, setPaymentScenario] = useState("success");
  const [orderPlaced, setOrderPlaced] = useState(false);
  const submitInProgress = useRef(false);
  const verifyInProgress = useRef(false);
  const redirectedOrderRef = useRef(null);
  const idempotencyRequest = useRef(null);
  const pendingChecked = useRef(false);

  useEffect(() => {
    if (accessToken && !cartLoading && !quote && !cartError) refreshCart();
  }, [accessToken, cartLoading, cartError, quote, refreshCart]);

  // Find a checkout that is still awaiting payment for this account.
  useEffect(() => {
    if (!accessToken || pendingChecked.current) return;
    pendingChecked.current = true;
    let cancelled = false;
    cartApi
      .getPendingCheckout(accessToken)
      .then((result) => {
        if (!cancelled && result?.payment?.transactionReference) {
          setPendingCheckout(result);
        }
      })
      .catch(() => {
        // Best-effort lookup; the normal checkout flow still works.
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  const resumePendingPayment = (record = pendingCheckout) => {
    if (!record) return;
    const reference = record?.payment?.transactionReference;
    if (reference) {
      try {
        localStorage.setItem("ecocart.pendingPayment", reference);
      } catch {
        // localStorage unavailable; the return page can still use the URL.
      }
    }
    setCheckoutError("");
    setVerificationMessage("");
    setCheckoutOrder(record);
    setStep(3);
  };

  useEffect(() => {
    if (
      cartAuthenticated &&
      !cartLoading &&
      !cartError &&
      quote &&
      cartItems.length === 0 &&
      !checkoutOrder &&
      !pendingCheckout &&
      !orderPlaced
    ) {
      navigate("/cart");
    }
  }, [cartAuthenticated, cartLoading, cartError, quote, cartItems.length, checkoutOrder, pendingCheckout, orderPlaced, navigate]);

  useEffect(() => {
    if (!orderPlaced) return;
    const timer = setTimeout(() => navigate("/account?tab=orders"), 1500);
    return () => clearTimeout(timer);
  }, [orderPlaced, navigate]);

  // Redirect to the hosted payment page once the backend returns a valid URL.
  useEffect(() => {
    if (!checkoutOrder || redirectedOrderRef.current === checkoutOrder.id) return;
    const rawUrl = checkoutOrder?.payment?.checkoutUrl;
    let validUrl = null;
    try {
      const parsed = new URL(rawUrl);
      if (
        ["http:", "https:"].includes(parsed.protocol) &&
        !parsed.hostname.endsWith(".invalid")
      ) {
        validUrl = parsed.href;
      }
    } catch {
      validUrl = null;
    }
    if (validUrl) {
      redirectedOrderRef.current = checkoutOrder.id;
      window.location.assign(validUrl);
    }
  }, [checkoutOrder]);

  const handleShippingChange = (event) => {
    const { name, value } = event.target;
    setShipping((previous) => ({ ...previous, [name]: value }));
    setShippingErrors((previous) => ({ ...previous, [name]: "" }));
  };

  const continueToPayment = () => {
    const errors = validateShipping(shipping);
    setShippingErrors(errors);
    const firstInvalidField = Object.keys(errors)[0];
    if (firstInvalidField) {
      document.getElementById(firstInvalidField)?.focus();
      return;
    }
    setStep(2);
  };

  const handlePlaceOrder = async () => {
    if (
      submitInProgress.current ||
      !cartAuthenticated ||
      !quote ||
      cartLoading ||
      cartMutating ||
      cartError ||
      cartItems.some((item) => !item.available)
    ) {
      return;
    }
    submitInProgress.current = true;
    setIsSubmitting(true);
    setCheckoutError("");
    setVerificationMessage("");

    const nameParts = shipping.fullName.trim().split(/\s+/);
    const trimmedShipping = Object.fromEntries(
      Object.entries(shipping).map(([field, value]) => [field, value.trim()])
    );
    const requestPayload = accessToken
      ? {
          shippingAddress: trimmedShipping,
          payment: {
            provider: "chapa",
            currency: "ETB",
            customer: {
              email: trimmedShipping.email,
              firstName: nameParts[0],
              lastName: nameParts.slice(1).join(" ") || nameParts[0],
              phoneNumber: trimmedShipping.phone,
            },
          },
        }
      : {
          shippingAddress: {
            fullName: trimmedShipping.fullName,
            email: trimmedShipping.email,
            phone: trimmedShipping.phone,
            addressLine: trimmedShipping.address,
            city: trimmedShipping.city,
            state: trimmedShipping.region,
            zip: trimmedShipping.postalCode,
            country: trimmedShipping.country,
          },
        };
    const serializedRequest = JSON.stringify(requestPayload);
    if (idempotencyRequest.current?.payload !== serializedRequest) {
      const randomPart =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      idempotencyRequest.current = {
        payload: serializedRequest,
        key: `checkout-${randomPart}`,
      };
    }

    try {
      if (accessToken) {
        const result = await cartApi.submitCheckout(
          accessToken,
          idempotencyRequest.current.key,
          requestPayload
        );
        const pendingReference = result?.payment?.transactionReference;
        if (pendingReference) {
          try {
            localStorage.setItem("ecocart.pendingPayment", pendingReference);
          } catch {
            // localStorage unavailable; the return page can still use the URL.
          }
        }
        setCheckoutOrder(result);
        setStep(3);
      } else {
        const result = await placeOrder({
          shippingAddress: requestPayload.shippingAddress,
          idempotencyKey: idempotencyRequest.current.key,
        });
        if (!result?.order) {
          setCheckoutError("Your cart is empty.");
          return;
        }
        setOrderPlaced(true);
      }
    } catch (error) {
      if (
        error?.status === 409 &&
        /already awaiting payment/i.test(error.message || "")
      ) {
        try {
          const pending = await cartApi.getPendingCheckout(accessToken);
          if (pending?.payment?.transactionReference) {
            setPendingCheckout(pending);
            resumePendingPayment(pending);
            return;
          }
        } catch {
          // Fall through and show the original checkout error.
        }
      }
      setCheckoutError(error.message || "Unable to submit checkout.");
    } finally {
      submitInProgress.current = false;
      setIsSubmitting(false);
    }
  };

  const handleVerifyPayment = async () => {
    const reference = checkoutOrder?.payment?.transactionReference;
    if (!reference || !accessToken || verifyInProgress.current) return;
    verifyInProgress.current = true;
    setIsVerifying(true);
    setCheckoutError("");
    setVerificationMessage("");
    try {
      const result = await cartApi.verifyPayment(
        accessToken,
        reference,
        paymentScenario
      );
      setCheckoutOrder((previous) =>
        previous
          ? {
              ...previous,
              status: result.orderStatus ?? previous.status,
              payment: {
                ...previous.payment,
                status: result.payment?.status ?? previous.payment?.status,
              },
            }
          : previous
      );
      if (
        result.payment?.status === "SUCCEEDED" &&
        result.orderStatus === "CONFIRMED"
      ) {
        recordConfirmedOrder({
          ...checkoutOrder,
          status: result.orderStatus,
        });
        setOrderPlaced(true);
        refreshCart();
      } else if (result.payment?.status === "FAILED") {
        setVerificationMessage(
          "The payment was not completed. Your order is not confirmed."
        );
      } else {
        setVerificationMessage(
          "Payment is still pending. Complete the hosted payment and verify again."
        );
      }
    } catch (error) {
      setCheckoutError(error.message || "Unable to verify payment.");
    } finally {
      verifyInProgress.current = false;
      setIsVerifying(false);
    }
  };

  const quoteLines = new Map((quote?.lines || []).map((line) => [line.itemId, line]));
  const unavailableItems = cartItems.some((item) => !item.available);
  const canContinue =
    cartAuthenticated &&
    !cartLoading &&
    !cartMutating &&
    !cartError &&
    !unavailableItems &&
    quote;

  return (
    <div className="min-h-screen bg-gray-100 px-4 sm:px-6 lg:px-10 py-6 sm:py-10">
      <div className="w-full max-w-6xl mx-auto">
        <button
          type="button"
          className="text-gray-500 hover:text-gray-700 mb-2 text-sm sm:text-base"
          onClick={() => navigate("/cart")}
        >
          ← Back to Cart
        </button>

        <h1 className="text-2xl sm:text-3xl font-semibold mb-6">Checkout</h1>

        {!cartAuthenticated && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-700" role="alert">
            Sign in to your account to continue to checkout.
          </div>
        )}
        {cartError && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-700" role="alert">
            <p>{cartError}</p>
            <button type="button" onClick={refreshCart} className="mt-2 font-semibold underline">
              Retry loading cart
            </button>
          </div>
        )}
        {unavailableItems && (
          <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-800" role="alert">
            One or more cart products are unavailable. Return to your cart to remove them.
          </div>
        )}

        {pendingCheckout && !checkoutOrder && !orderPlaced && (
          <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900" role="status">
            <p className="font-medium">You have an order awaiting payment.</p>
            <p className="mt-1 text-sm">
              Order {pendingCheckout.id} ·{" "}
              {formatCents(pendingCheckout.totalCents, pendingCheckout.currency)}.
              Finish it before you start a new checkout.
            </p>
            <button
              type="button"
              onClick={() => resumePendingPayment()}
              className="mt-3 rounded-lg bg-green-600 px-4 py-2 font-semibold text-white hover:bg-green-700"
            >
              Finish pending payment
            </button>
          </div>
        )}

        {!checkoutOrder && !orderPlaced && (
          <div className="flex flex-wrap justify-center gap-6 sm:gap-10 mb-6" aria-label="Checkout progress">
            <Step label="Shipping" active={step === 1} />
            <Step label="Payment" active={step === 2} />
            <Step label="Review" active={step === 3} />
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-6">
          <div className="flex-[3]">
            <AnimatePresence mode="wait">
              {checkoutOrder ? (
                <motion.div key="payment-status" {...animation}>
                  <PaymentStatus
                    order={checkoutOrder}
                    message={verificationMessage}
                    error={checkoutError}
                    isVerifying={isVerifying}
                    scenario={paymentScenario}
                    onScenarioChange={setPaymentScenario}
                    onVerify={handleVerifyPayment}
                  />
                </motion.div>
              ) : (
                <>
                  {step === 1 && (
                    <motion.div key="shipping" {...animation}>
                      <Shipping
                        shipping={shipping}
                        errors={shippingErrors}
                        disabled={!canContinue}
                        onChange={handleShippingChange}
                        onNext={continueToPayment}
                      />
                    </motion.div>
                  )}
                  {step === 2 && (
                    <motion.div key="payment" {...animation}>
                      <Payment
                        disabled={!canContinue}
                        onNext={() => setStep(3)}
                        onBack={() => setStep(1)}
                      />
                    </motion.div>
                  )}
                  {step === 3 && (
                    <motion.div key="review" {...animation}>
                      <Review
                        shipping={shipping}
                        error={checkoutError}
                        isSubmitting={isSubmitting}
                        disabled={!canContinue}
                        onBack={() => setStep(2)}
                        onPlaceOrder={handlePlaceOrder}
                      />
                    </motion.div>
                  )}
                </>
              )}
            </AnimatePresence>
          </div>

          <div className="flex-1 bg-white p-4 sm:p-5 rounded-xl shadow-sm">
            <h2 className="font-semibold mb-4">Order Summary</h2>
            {cartLoading ? (
              <p className="py-4 text-gray-500" role="status">Loading current prices…</p>
            ) : (
              <>
                <div className="space-y-3 mb-4">
                  {cartItems.map((item) => {
                    const line = quoteLines.get(item.id);
                    return (
                      <div key={item.id} className="flex gap-3 items-center">
                        <img
                          src={item.image}
                          alt=""
                          className="w-10 h-10 sm:w-12 sm:h-12 rounded object-cover"
                        />
                        <div className="flex-1">
                          <p className="font-medium text-sm">{item.name}</p>
                          <small className="text-gray-500">Qty: {item.quantity}</small>
                        </div>
                        <p className="font-medium text-sm">
                          {line ? formatCents(line.lineTotalCents, quote.currency) : "—"}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <hr className="my-4" />
                <div className="space-y-2 text-sm sm:text-base">
                  <p className="flex justify-between">
                    <span>Subtotal</span>
                    <span>{quote ? formatCents(quote.subtotalCents, quote.currency) : "—"}</span>
                  </p>
                  <p className="flex justify-between">
                    <span>Shipping</span>
                    <span>{quote ? formatCents(quote.shippingCents, quote.currency) : "—"}</span>
                  </p>
                  <p className="flex justify-between">
                    <span>Tax</span>
                    <span>{quote ? formatCents(quote.taxCents, quote.currency) : "—"}</span>
                  </p>
                  <h3 className="flex justify-between font-semibold mt-2">
                    <span>Total</span>
                    <span className="text-green-600">
                      {quote ? formatCents(quote.totalCents, quote.currency) : "—"}
                    </span>
                  </h3>
                </div>
              </>
            )}
            {!checkoutOrder && (
              <button
                type="button"
                disabled={!cartAuthenticated || cartLoading || cartMutating}
                onClick={() => refreshCart()}
                className="mt-4 text-sm text-green-700 underline disabled:opacity-50"
              >
                Refresh prices
              </button>
            )}
          </div>
        </div>
      </div>

      {orderPlaced && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="max-w-sm w-full bg-white rounded-3xl p-6 text-center shadow-2xl" role="status">
            <h2 className="text-xl sm:text-2xl font-bold text-green-700 mb-2">
              {accessToken ? "Payment confirmed" : "Order placed"}
            </h2>
            <p className="text-gray-600 mb-4 text-sm sm:text-base">
              {accessToken
                ? "Your order is confirmed by the server."
                : "Your order was saved to your account."}
            </p>
            <p className="text-sm text-gray-500">Redirecting to your orders…</p>
          </div>
        </div>
      )}
    </div>
  );
}

function Step({ label, active }) {
  return (
    <div className="flex items-center gap-2" aria-current={active ? "step" : undefined}>
      <motion.div
        className="w-6 h-6 sm:w-7 sm:h-7 rounded-full"
        animate={{
          backgroundColor: active ? "#16a34a" : "#ddd",
          scale: active ? 1.2 : 1,
        }}
      />
      <span className={`text-sm sm:text-base ${active ? "text-green-600" : "text-gray-400"}`}>
        {label}
      </span>
    </div>
  );
}

function Shipping({ shipping, errors, disabled, onChange, onNext }) {
  return (
    <form
      className="bg-white p-4 sm:p-6 rounded-xl shadow-sm space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onNext();
      }}
      noValidate
    >
      <h2 className="font-semibold">Shipping Information</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field name="fullName" label="Full name" value={shipping.fullName} onChange={onChange} error={errors.fullName} />
        <Field name="email" label="Email" type="email" value={shipping.email} onChange={onChange} error={errors.email} />
      </div>
      <Field name="phone" label="Phone number" type="tel" value={shipping.phone} onChange={onChange} error={errors.phone} />
      <Field name="address" label="Street address" value={shipping.address} onChange={onChange} error={errors.address} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field name="city" label="City" value={shipping.city} onChange={onChange} error={errors.city} />
        <Field name="region" label="State, province, or region" value={shipping.region} onChange={onChange} error={errors.region} />
        <Field name="postalCode" label="Postal code" value={shipping.postalCode} onChange={onChange} error={errors.postalCode} />
        <Field name="country" label="Country" value={shipping.country} onChange={onChange} error={errors.country} />
      </div>
      <button type="submit" disabled={disabled} className="w-full bg-green-600 text-white py-3 rounded-lg hover:bg-green-700 disabled:opacity-50">
        Continue to Payment →
      </button>
    </form>
  );
}

function Payment({ disabled, onNext, onBack }) {
  return (
    <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm space-y-4">
      <h2 className="font-semibold">Payment</h2>
      <div className="rounded-lg border border-green-200 bg-green-50 p-4">
        <p className="font-medium text-gray-900">Secure hosted checkout</p>
        <p className="mt-1 text-sm text-gray-600">
          Payment is processed by the configured provider. No card number or security code is collected by Eco-Cart.
        </p>
        <p className="mt-2 text-sm text-gray-600">
          When hosted checkout is enabled, payment stays pending until the server verifies it.
        </p>
      </div>
      <div className="flex flex-col sm:flex-row gap-3">
        <button type="button" className="flex-1 border rounded-lg py-3" onClick={onBack}>
          Back
        </button>
        <button type="button" disabled={disabled} className="flex-1 bg-green-600 text-white rounded-lg py-3 disabled:opacity-50" onClick={onNext}>
          Review Order →
        </button>
      </div>
    </div>
  );
}

function Review({ shipping, error, isSubmitting, disabled, onBack, onPlaceOrder }) {
  return (
    <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm space-y-4">
      <h2 className="font-semibold">Review Order</h2>
      <div className="rounded-lg bg-gray-50 p-4 text-sm text-gray-700">
        <p className="font-medium">{shipping.fullName}</p>
        <p>{shipping.email}</p>
        <p>{shipping.phone}</p>
        <p>{shipping.address}, {shipping.city}, {shipping.region} {shipping.postalCode}</p>
        <p>{shipping.country}</p>
      </div>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <div className="flex flex-col sm:flex-row gap-3">
        <button type="button" className="flex-1 border rounded-lg py-3" onClick={onBack}>
          Back
        </button>
        <button
          type="button"
          disabled={isSubmitting || disabled}
          className="flex-1 bg-green-600 text-white rounded-lg py-3 disabled:opacity-50"
          onClick={onPlaceOrder}
        >
          {isSubmitting ? "Submitting…" : "Place Order"}
        </button>
      </div>
    </div>
  );
}

function PaymentStatus({
  order,
  message,
  error,
  isVerifying,
  scenario,
  onScenarioChange,
  onVerify,
}) {
  const checkoutUrl = order.payment?.checkoutUrl;
  const validCheckoutUrl = (() => {
    try {
      const url = new URL(checkoutUrl);
      if (!["https:", "http:"].includes(url.protocol)) return null;
      // Older sandbox orders stored an unreachable .invalid link.
      if (url.hostname.endsWith(".invalid")) return null;
      return url.href;
    } catch {
      return null;
    }
  })();

  return (
    <div className="bg-white p-4 sm:p-6 rounded-xl shadow-sm space-y-4">
      <h2 className="text-lg font-semibold">Payment status: {order.payment?.status || "PENDING"}</h2>
      <p className="text-sm text-gray-600">
        Order {order.id} is awaiting payment verification. It is not confirmed yet.
      </p>
      {validCheckoutUrl && (
        <a
          href={validCheckoutUrl}
          target="_blank"
          rel="noreferrer"
          className="block rounded-lg bg-green-600 px-4 py-3 text-center font-semibold text-white hover:bg-green-700"
        >
          Continue to hosted payment
        </a>
      )}
      {!validCheckoutUrl && (
        <p className="text-sm text-amber-800" role="alert">
          No hosted payment page is available for this order. Use the sandbox verify button below.
        </p>
      )}
      <label className="block text-sm font-medium text-gray-700">
        Sandbox test result
        <select
          value={scenario}
          onChange={(event) => onScenarioChange(event.target.value)}
          className="mt-1 w-full rounded-lg border border-gray-200 p-3"
        >
          <option value="success">Success (paid)</option>
          <option value="failure">Failure (declined)</option>
          <option value="pending">Pending (not completed)</option>
        </select>
      </label>
      <p className="text-xs text-gray-500">
        This is a simulated sandbox payment. No real money is charged.
      </p>
      {message && <p className="text-sm text-amber-800" role="status">{message}</p>}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <button
        type="button"
        disabled={isVerifying || !order.payment?.transactionReference}
        onClick={onVerify}
        className="w-full rounded-lg border border-green-600 py-3 font-semibold text-green-700 disabled:opacity-50"
      >
        {isVerifying ? "Verifying…" : "I completed payment — verify"}
      </button>
    </div>
  );
}

function Field({ name, label, type = "text", value, onChange, error }) {
  const errorId = `${name}-error`;
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium text-gray-700">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`w-full p-3 rounded-lg border ${
          error ? "border-red-500" : "border-gray-200"
        }`}
      />
      {error && <p id={errorId} className="text-red-600 text-xs mt-1" role="alert">{error}</p>}
    </div>
  );
}

const animation = {
  initial: { opacity: 0, x: 60 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -60 },
};

export default Checkout;
