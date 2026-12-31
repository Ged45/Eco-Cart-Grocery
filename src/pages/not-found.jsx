import { Link, useLocation } from "react-router-dom";
import CheckoutReturn from "./checkout-return";

const PAYMENT_REFERENCE_PARAMS = [
  "trx_ref",
  "tx_ref",
  "merchant_reference",
  "reference",
  "payment_reference",
  "ref_id",
];

function looksLikePaymentReturn(pathname, search) {
  const params = new URLSearchParams(search);
  if (PAYMENT_REFERENCE_PARAMS.some((key) => params.has(key))) return true;
  return (
    /(checkout|payment|payments|chapa|order)/i.test(pathname) &&
    /(return|callback|success|complete|confirm)/i.test(pathname)
  );
}

export function NotFound() {
  const location = useLocation();

  if (looksLikePaymentReturn(location.pathname, location.search)) {
    return <CheckoutReturn />;
  }

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 py-16 text-center">
      <h1 className="text-3xl font-bold text-gray-900 mb-2">Page not found</h1>
      <p className="text-gray-600 mb-6">
        The page you opened does not exist or was moved.
      </p>
      <div className="flex flex-col sm:flex-row gap-3">
        <Link
          to="/"
          className="rounded-lg bg-green-600 px-5 py-3 font-semibold text-white hover:bg-green-700"
        >
          Back to shop
        </Link>
        <Link
          to="/account?tab=orders"
          className="rounded-lg border border-green-600 px-5 py-3 font-semibold text-green-700 hover:bg-green-50"
        >
          View my orders
        </Link>
      </div>
    </div>
  );
}

export default NotFound;
