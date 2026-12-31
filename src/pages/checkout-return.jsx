import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ShieldCheck, XCircle, Clock } from "lucide-react";
import { cartApi } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";

const PENDING_KEY = "ecocart.pendingPayment";
const REFERENCE_PARAMS = [
  "trx_ref",
  "tx_ref",
  "merchant_reference",
  "reference",
  "payment_reference",
  "ref_id",
];

function storedReference() {
  try {
    const value = localStorage.getItem(PENDING_KEY);
    if (!value) return null;
    if (value.startsWith("{")) {
      return JSON.parse(value)?.reference ?? null;
    }
    return value;
  } catch {
    return null;
  }
}

function clearStoredReference() {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // localStorage unavailable; nothing to clear.
  }
}

export function CheckoutReturn() {
  const { accessToken } = useAuth();
  const { refreshCart } = useCart();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [state, setState] = useState({ status: "verifying", result: null, error: "" });
  const startedRef = useRef(false);

  const references = (() => {
    const values = [];
    const add = (value) => {
      const text = String(value ?? "").trim();
      if (text && !values.includes(text)) values.push(text);
    };
    REFERENCE_PARAMS.forEach((key) => add(searchParams.get(key)));
    add(storedReference());
    return values;
  })();

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    if (!accessToken) {
      setState({ status: "signed-out", result: null, error: "" });
      return;
    }
    if (references.length === 0) {
      setState({ status: "no-reference", result: null, error: "" });
      return;
    }

    const verify = async () => {
      let lastError = "";
      for (const reference of references) {
        try {
          const result = await cartApi.verifyPayment(accessToken, reference);
          const paymentStatus = result?.payment?.status;
          const orderStatus = result?.orderStatus;
          if (paymentStatus === "SUCCEEDED" && orderStatus === "CONFIRMED") {
            clearStoredReference();
            refreshCart();
            setState({ status: "success", result, error: "" });
            return;
          }
          if (paymentStatus === "FAILED") {
            clearStoredReference();
            refreshCart();
            setState({ status: "failed", result, error: "" });
            return;
          }
          setState({ status: "pending", result, error: "" });
          return;
        } catch (error) {
          lastError = error?.message || "Could not verify the payment.";
          if (error?.status && error.status !== 404) break;
        }
      }
      setState({ status: "error", result: null, error: lastError });
    };

    verify();
  }, [accessToken, references, refreshCart]);

  const { status, result, error } = state;
  const paymentStatus = result?.payment?.status;

  return (
    <div className="min-h-screen bg-gray-100 px-4 py-10">
      <div className="mx-auto max-w-md rounded-2xl bg-white p-8 shadow-xl text-center">
        <h1 className="text-2xl font-bold">Payment result</h1>

        {status === "verifying" && (
          <div className="mt-6 space-y-3" role="status">
            <Clock className="mx-auto text-amber-500" size={40} />
            <p className="text-gray-600">Checking your payment with the server…</p>
          </div>
        )}

        {status === "signed-out" && (
          <div className="mt-6 space-y-4" role="status">
            <p className="text-gray-600">
              Sign in with the account that placed the order. Then open this
              page again to confirm the payment.
            </p>
            <Link
              to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
              className="block rounded-lg bg-green-600 py-3 font-semibold text-white"
            >
              Log in
            </Link>
            <Link to="/" className="block text-sm text-green-700 underline">
              Back to shop
            </Link>
          </div>
        )}

        {status === "no-reference" && (
          <div className="mt-6 space-y-4" role="status">
            <p className="text-gray-600">
              No payment reference was found on this page. Check your orders to
              see the payment status.
            </p>
            <Link
              to="/account?tab=orders"
              className="block rounded-lg bg-green-600 py-3 font-semibold text-white"
            >
              View my orders
            </Link>
            <Link to="/" className="block text-sm text-green-700 underline">
              Back to shop
            </Link>
          </div>
        )}

        {status === "success" && (
          <div className="mt-6 space-y-4" role="status">
            <ShieldCheck className="mx-auto text-green-600" size={40} />
            <h2 className="text-xl font-bold text-green-700">Payment confirmed</h2>
            <p className="text-sm text-gray-600">
              Your order is confirmed. Order status: {result?.orderStatus}.
            </p>
            <Link
              to="/account?tab=orders"
              className="block rounded-lg bg-green-600 py-3 font-semibold text-white"
            >
              View my orders
            </Link>
            <Link to="/" className="block text-sm text-green-700 underline">
              Back to shop
            </Link>
          </div>
        )}

        {status === "pending" && (
          <div className="mt-6 space-y-4" role="status">
            <Clock className="mx-auto text-amber-500" size={40} />
            <h2 className="text-xl font-bold text-amber-600">Payment pending</h2>
            <p className="text-sm text-gray-600">
              The payment is not completed yet. Order status: {result?.orderStatus}.
            </p>
            <Link
              to="/account?tab=orders"
              className="block rounded-lg bg-green-600 py-3 font-semibold text-white"
            >
              View my orders
            </Link>
            <Link to="/" className="block text-sm text-green-700 underline">
              Back to shop
            </Link>
          </div>
        )}

        {status === "failed" && (
          <div className="mt-6 space-y-4" role="status">
            <XCircle className="mx-auto text-red-500" size={40} />
            <h2 className="text-xl font-bold text-red-600">Payment failed</h2>
            <p className="text-sm text-gray-600">
              The order was not confirmed. Order status: {result?.orderStatus}.
            </p>
            <Link
              to="/account?tab=orders"
              className="block rounded-lg bg-green-600 py-3 font-semibold text-white"
            >
              View my orders
            </Link>
            <Link to="/" className="block text-sm text-green-700 underline">
              Back to shop
            </Link>
          </div>
        )}

        {status === "error" && (
          <div className="mt-6 space-y-4" role="alert">
            <XCircle className="mx-auto text-red-500" size={40} />
            <h2 className="text-xl font-bold text-red-600">
              Could not verify the payment
            </h2>
            <p className="text-sm text-gray-600">
              {error || "Open your orders to check the payment status."}
            </p>
            <Link
              to="/account?tab=orders"
              className="block rounded-lg bg-green-600 py-3 font-semibold text-white"
            >
              View my orders
            </Link>
            <Link to="/" className="block text-sm text-green-700 underline">
              Back to shop
            </Link>
          </div>
        )}

        {paymentStatus && status !== "success" && status !== "failed" && (
          <p className="mt-4 text-xs text-gray-500">
            Payment status: {paymentStatus}
          </p>
        )}
      </div>
    </div>
  );
}

export default CheckoutReturn;
