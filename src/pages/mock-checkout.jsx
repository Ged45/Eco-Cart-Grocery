import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ShieldCheck, XCircle, Clock } from "lucide-react";
import { cartApi } from "../api/client";
import { useAuth } from "../context/AuthContext";

export function MockCheckout() {
  const { reference } = useParams();
  const { accessToken, user } = useAuth();
  const [isPaying, setIsPaying] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const pay = async (scenario) => {
    if (isPaying) return;
    if (!accessToken) {
      setError("Sign in to complete this payment, then open this link again.");
      return;
    }
    setIsPaying(true);
    setError("");
    try {
      const response = await cartApi.verifyPayment(
        accessToken,
        reference,
        scenario
      );
      setResult(response);
    } catch (err) {
      setError(err.message || "Could not verify the payment.");
    } finally {
      setIsPaying(false);
    }
  };

  const paymentStatus = result?.payment?.status;
  const orderStatus = result?.orderStatus;

  return (
    <div className="min-h-screen bg-gray-100 px-4 py-10">
      <div className="mx-auto max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold">Chapa sandbox checkout</h1>
          <p className="mt-1 text-sm text-gray-500">
            Test payment page. No real money is charged.
          </p>
        </div>

        <div className="mb-6 rounded-lg bg-gray-50 p-4 text-sm text-gray-700">
          <p>
            <span className="font-medium">Payment reference:</span> {reference}
          </p>
          {user?.email && (
            <p>
              <span className="font-medium">Customer:</span> {user.email}
            </p>
          )}
        </div>

        {!accessToken && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            You are not signed in.{" "}
            <Link to="/login" className="font-semibold underline">
              Log in
            </Link>{" "}
            with the account that placed the order, then open this link again.
          </div>
        )}

        {!result && (
          <div className="space-y-3">
            <button
              type="button"
              disabled={isPaying || !accessToken}
              onClick={() => pay("success")}
              className="w-full rounded-lg bg-green-600 py-3 font-semibold text-white hover:bg-green-700 disabled:opacity-50"
            >
              {isPaying ? "Processing…" : "Pay now (sandbox success)"}
            </button>
            <button
              type="button"
              disabled={isPaying || !accessToken}
              onClick={() => pay("failure")}
              className="w-full rounded-lg border border-red-300 py-3 font-semibold text-red-700 disabled:opacity-50"
            >
              Simulate failed payment
            </button>
            <p className="text-xs text-gray-500">
              The result is verified by the Eco-Cart server. This page only
              simulates the host.
            </p>
          </div>
        )}

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}

        {result && (
          <div className="space-y-4 text-center">
            {paymentStatus === "SUCCEEDED" && orderStatus === "CONFIRMED" ? (
              <>
                <ShieldCheck className="mx-auto text-green-600" size={40} />
                <h2 className="text-xl font-bold text-green-700">
                  Payment confirmed
                </h2>
                <p className="text-sm text-gray-600">
                  Your order is confirmed. Order status: {orderStatus}.
                </p>
              </>
            ) : paymentStatus === "PENDING" ? (
              <>
                <Clock className="mx-auto text-amber-500" size={40} />
                <h2 className="text-xl font-bold text-amber-600">
                  Payment pending
                </h2>
                <p className="text-sm text-gray-600">
                  The payment is not completed yet. Order status: {orderStatus}.
                </p>
              </>
            ) : (
              <>
                <XCircle className="mx-auto text-red-500" size={40} />
                <h2 className="text-xl font-bold text-red-600">
                  Payment failed
                </h2>
                <p className="text-sm text-gray-600">
                  The order was not confirmed. Order status: {orderStatus}.
                </p>
              </>
            )}
            <div className="flex flex-col gap-2">
              <Link
                to="/account?tab=orders"
                className="rounded-lg bg-green-600 py-3 font-semibold text-white"
              >
                View my orders
              </Link>
              <Link to="/" className="text-sm text-green-700 underline">
                Back to shop
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default MockCheckout;
