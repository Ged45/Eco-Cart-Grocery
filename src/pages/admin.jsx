import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  RefreshCw,
  Clock,
  ChevronLeft,
  ChevronRight,
  X,
  AlertTriangle,
  LogOut,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AdminNav from "../components/AdminNav";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api/v1";

const STATUS_OPTIONS = [
  "ALL",
  "PENDING_PAYMENT",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "EXPIRED",
];

// Transitions the admin can apply via the UI.
// Keys are current status; values are allowed next statuses.
const NEXT_STATUSES = {
  PENDING_PAYMENT: ["CANCELLED", "EXPIRED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
  EXPIRED: [],
};

const STATUS_STYLES = {
  PENDING_PAYMENT: "bg-yellow-50 text-yellow-700 border-yellow-200",
  CONFIRMED: "bg-green-50 text-green-700 border-green-200",
  PROCESSING: "bg-blue-50 text-blue-700 border-blue-200",
  SHIPPED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  DELIVERED: "bg-green-100 text-green-800 border-green-300",
  CANCELLED: "bg-red-50 text-red-700 border-red-200",
  EXPIRED: "bg-gray-100 text-gray-500 border-gray-200",
};

const PAGE_SIZE = 15;

function StatusBadge({ status }) {
  const style =
    STATUS_STYLES[status] ?? "bg-gray-100 text-gray-500 border-gray-200";
  return (
    <span
      className={`inline-block text-xs font-semibold px-2.5 py-1 rounded-full border ${style}`}
    >
      {status}
    </span>
  );
}

function fmt(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

function shortId(uuid) {
  return uuid ? uuid.slice(0, 8).toUpperCase() : "—";
}

function formatDate(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// ── Detail slide-over ────────────────────────────────────────────────────────
function OrderDetail({ order, adminId, accessToken, onClose, onStatusChange }) {
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState(null);
  const nextStatuses = NEXT_STATUSES[order.status] ?? [];

  const handleStatusChange = async (newStatus) => {
    setUpdating(true);
    setUpdateError(null);
    try {
      const res = await fetch(`${API_BASE}/orders/${order.id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          "x-admin-id": adminId,
        },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message ?? `HTTP ${res.status}`);
      }
      const updated = await res.json();
      onStatusChange(updated);
    } catch (err) {
      setUpdateError(err.message);
    } finally {
      setUpdating(false);
    }
  };

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "tween", duration: 0.25 }}
      className="fixed inset-y-0 right-0 w-full sm:w-[480px] bg-white shadow-2xl z-50 flex flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b">
        <div>
          <p className="font-bold text-gray-900">Order #{shortId(order.id)}</p>
          <p className="text-xs text-gray-400 mt-0.5 font-mono">{order.id}</p>
        </div>
        <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100">
          <X className="w-5 h-5 text-gray-500" />
        </button>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
        {/* Status + change */}
        <section>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
            Status
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            <StatusBadge status={order.status} />
            {nextStatuses.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-gray-400">Change to:</span>
                {nextStatuses.map((s) => (
                  <button
                    key={s}
                    disabled={updating}
                    onClick={() => handleStatusChange(s)}
                    className={`text-xs px-3 py-1.5 rounded-lg border font-medium transition-colors disabled:opacity-50
                      ${STATUS_STYLES[s] ?? "bg-gray-50 border-gray-200 text-gray-600"} hover:opacity-80`}
                  >
                    {updating ? "…" : s}
                  </button>
                ))}
              </div>
            )}
          </div>
          {updateError && (
            <p className="mt-2 text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">
              {updateError}
            </p>
          )}
        </section>

        {/* Meta */}
        <section className="grid grid-cols-2 gap-4 text-sm">
          <Detail label="Customer ID" value={shortId(order.userId)} mono />
          <Detail label="Date" value={formatDate(order.createdAt)} />
          <Detail label="Currency" value={order.currency ?? "USD"} />
          <Detail
            label="Reservation expires"
            value={
              order.reservationExpiresAt
                ? formatDate(order.reservationExpiresAt)
                : "—"
            }
          />
        </section>

        {/* Totals */}
        <section>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
            Totals
          </p>
          <div className="bg-gray-50 rounded-lg px-4 py-3 space-y-1.5 text-sm">
            <Row label="Subtotal" value={fmt(order.subtotalCents)} />
            <Row
              label="Shipping"
              value={
                order.shippingCents === 0 ? "Free" : fmt(order.shippingCents)
              }
            />
            <Row label="Tax" value={fmt(order.taxCents)} />
            <div className="border-t pt-1.5 mt-1.5">
              <Row label="Total" value={fmt(order.totalCents)} bold />
            </div>
          </div>
        </section>

        {/* Shipping address */}
        {order.shippingAddress && (
          <section>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
              Shipping Address
            </p>
            <div className="bg-gray-50 rounded-lg px-4 py-3 text-sm text-gray-700 space-y-0.5">
              {Object.entries(order.shippingAddress).map(([k, v]) =>
                v ? (
                  <p key={k}>
                    <span className="text-gray-400 capitalize">{k}: </span>
                    {String(v)}
                  </p>
                ) : null,
              )}
            </div>
          </section>
        )}

        {/* Items */}
        {Array.isArray(order.items) && order.items.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
              Items ({order.items.length})
            </p>
            <div className="space-y-2">
              {order.items.map((item, i) => (
                <div
                  key={item.productId ?? i}
                  className="flex items-center justify-between gap-3 bg-gray-50 rounded-lg px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-gray-900">
                      {item.productName}
                    </p>
                    <p className="text-gray-400 text-xs">
                      {item.unit} · qty {item.quantity}
                    </p>
                  </div>
                  <p className="font-semibold text-gray-900 shrink-0">
                    {fmt(item.unitPriceCents * item.quantity)}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Payments */}
        {Array.isArray(order.payments) && order.payments.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
              Payments
            </p>
            <div className="space-y-2">
              {order.payments.map((p, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 bg-gray-50 rounded-lg px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-gray-900 capitalize">
                      {p.provider}
                    </p>
                    <p className="text-gray-400 text-xs">
                      {formatDate(p.createdAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <StatusBadge status={p.status} />
                    <p className="text-xs text-gray-500 mt-1">
                      {fmt(p.amountCents)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </motion.div>
  );
}

function Detail({ label, value, mono }) {
  return (
    <div>
      <p className="text-xs text-gray-400 mb-0.5">{label}</p>
      <p
        className={`text-gray-900 font-medium ${mono ? "font-mono text-xs" : "text-sm"}`}
      >
        {value ?? "—"}
      </p>
    </div>
  );
}

function Row({ label, value, bold }) {
  return (
    <div className="flex justify-between">
      <span className={bold ? "font-semibold text-gray-900" : "text-gray-500"}>
        {label}
      </span>
      <span className={bold ? "font-bold text-gray-900" : "text-gray-900"}>
        {value}
      </span>
    </div>
  );
}

// ── Main admin page ──────────────────────────────────────────────────────────
export function AdminPage() {
  const navigate = useNavigate();
  const { user, isAdmin, sessionReady, logout, accessToken } = useAuth();

  // Guard — redirect non-admins once session is settled.
  useEffect(() => {
    if (sessionReady && !isAdmin) navigate("/login", { replace: true });
  }, [sessionReady, isAdmin, navigate]);

  if (!sessionReady) return null;

  const adminId = user?.adminId ?? "";

  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [sweeping, setSweeping] = useState(false);
  const [sweepResult, setSweepResult] = useState(null);
  const fetchRef = useRef(0);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const fetchOrders = useCallback(
    async (pg, status) => {
      if (!adminId) return;
      const id = ++fetchRef.current;
      setLoading(true);
      setFetchError(null);
      try {
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(pg * PAGE_SIZE),
        });
        if (status !== "ALL") params.set("status", status);
        const res = await fetch(`${API_BASE}/admin/orders?${params}`, {
          headers: {
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            "x-admin-id": adminId,
          },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (id !== fetchRef.current) return; // stale response
        setOrders(data.orders ?? []);
        setTotal(data.total ?? 0);
      } catch (err) {
        if (id === fetchRef.current) setFetchError(err.message);
      } finally {
        if (id === fetchRef.current) setLoading(false);
      }
    },
    [adminId, accessToken],
  );

  // Fetch order detail when selected from the list.
  const openDetail = async (summaryOrder) => {
    try {
      const res = await fetch(`${API_BASE}/admin/orders/${summaryOrder.id}`, {
        headers: {
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          "x-admin-id": adminId,
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSelectedOrder(await res.json());
    } catch {
      // Fall back to showing summary data if detail fetch fails.
      setSelectedOrder(summaryOrder);
    }
  };

  useEffect(() => {
    fetchOrders(page, statusFilter);
  }, [fetchOrders, page, statusFilter]);

  const handleStatusFilterChange = (s) => {
    setStatusFilter(s);
    setPage(0);
  };

  const handleDetailStatusChange = (updatedOrder) => {
    setSelectedOrder(updatedOrder);
    setOrders((prev) =>
      prev.map((o) =>
        o.id === updatedOrder.id ? { ...o, status: updatedOrder.status } : o,
      ),
    );
  };

  const handleSweep = async () => {
    setSweeping(true);
    setSweepResult(null);
    try {
      const res = await fetch(`${API_BASE}/orders/expire-pending`, {
        method: "POST",
        headers: {
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          "x-admin-id": adminId,
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSweepResult({ ok: true, expired: data.expired });
      fetchOrders(page, statusFilter);
    } catch (err) {
      setSweepResult({ ok: false, message: err.message });
    } finally {
      setSweeping(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  if (!isAdmin) return null;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Top bar */}
      <div className="bg-white border-b sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 bg-green-600 rounded-lg flex items-center justify-center">
              <span className="text-white text-xs font-bold">A</span>
            </div>
            <span className="font-bold text-gray-900 text-sm">
              Admin Dashboard
            </span>
            <span className="hidden sm:block text-gray-300">|</span>
            <span className="hidden sm:block text-gray-500 text-sm">
              Order Management
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-400 hidden sm:block">
              {user?.email}
            </span>
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 text-sm text-red-600 hover:text-red-700"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:block">Logout</span>
            </button>
          </div>
        </div>
        <AdminNav />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Page heading + actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Orders</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {total} order{total !== 1 ? "s" : ""} total
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {/* Expire sweep */}
            <button
              onClick={handleSweep}
              disabled={sweeping}
              className="flex items-center gap-2 px-4 py-2 text-sm border border-yellow-300 text-yellow-700 bg-yellow-50 rounded-lg hover:bg-yellow-100 disabled:opacity-50 transition-colors"
            >
              <Clock className="w-4 h-4" />
              {sweeping ? "Sweeping…" : "Expire Pending"}
            </button>
            {/* Refresh */}
            <button
              onClick={() => fetchOrders(page, statusFilter)}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 text-sm border border-gray-200 text-gray-600 bg-white rounded-lg hover:bg-gray-50 disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        </div>

        {/* Sweep result banner */}
        <AnimatePresence>
          {sweepResult && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`mb-4 px-4 py-3 rounded-lg text-sm flex items-center justify-between gap-3 ${
                sweepResult.ok
                  ? "bg-green-50 text-green-700 border border-green-200"
                  : "bg-red-50 text-red-700 border border-red-200"
              }`}
            >
              <span>
                {sweepResult.ok
                  ? `Sweep complete — ${sweepResult.expired} order${sweepResult.expired !== 1 ? "s" : ""} expired.`
                  : `Sweep failed: ${sweepResult.message}`}
              </span>
              <button onClick={() => setSweepResult(null)} className="shrink-0">
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Status filter tabs */}
        <div className="flex gap-1.5 flex-wrap mb-5 overflow-x-auto pb-1">
          {STATUS_OPTIONS.map((s) => (
            <button
              key={s}
              onClick={() => handleStatusFilterChange(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === s
                  ? "bg-green-600 text-white"
                  : "bg-white border border-gray-200 text-gray-600 hover:border-green-300 hover:text-green-700"
              }`}
            >
              {s === "ALL" ? "All Statuses" : s}
            </button>
          ))}
        </div>

        {/* Error state */}
        {fetchError && (
          <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3 text-sm text-red-700">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Failed to load orders: {fetchError}. Is the backend running?
            </span>
          </div>
        )}

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {/* Table header */}
          <div className="hidden md:grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr_1.5fr] gap-4 px-5 py-3 bg-gray-50 border-b text-xs font-semibold text-gray-500 uppercase tracking-wide">
            <span>Order</span>
            <span>Customer</span>
            <span>Items</span>
            <span>Total</span>
            <span>Date</span>
            <span>Status</span>
          </div>

          {loading && orders.length === 0 ? (
            <div className="flex items-center justify-center py-20 text-gray-400 gap-3">
              <RefreshCw className="w-5 h-5 animate-spin" />
              <span className="text-sm">Loading orders…</span>
            </div>
          ) : orders.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400 gap-2">
              <span className="text-2xl">📦</span>
              <span className="text-sm">No orders found</span>
            </div>
          ) : (
            orders.map((order) => (
              <motion.div
                key={order.id}
                layout
                onClick={() => openDetail(order)}
                className="grid grid-cols-1 md:grid-cols-[2fr_1.5fr_1fr_1fr_1fr_1.5fr] gap-2 md:gap-4 items-center px-5 py-4 border-b last:border-b-0 hover:bg-gray-50 cursor-pointer transition-colors"
              >
                {/* Order id */}
                <div>
                  <p className="font-mono font-semibold text-sm text-gray-900">
                    #{shortId(order.id)}
                  </p>
                  <p className="text-xs text-gray-400 truncate">{order.id}</p>
                </div>
                {/* Customer */}
                <div>
                  <p className="text-xs text-gray-500 font-mono">
                    {shortId(order.userId)}
                  </p>
                </div>
                {/* Item count */}
                <div>
                  <p className="text-sm text-gray-700">
                    {order.itemCount} item{order.itemCount !== 1 ? "s" : ""}
                  </p>
                </div>
                {/* Total */}
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    {fmt(order.totalCents)}
                  </p>
                </div>
                {/* Date */}
                <div>
                  <p className="text-xs text-gray-500">
                    {formatDate(order.createdAt)}
                  </p>
                </div>
                {/* Status */}
                <div>
                  <StatusBadge status={order.status} />
                </div>
              </motion.div>
            ))
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4">
            <p className="text-sm text-gray-500">
              Page {page + 1} of {totalPages}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                className="p-2 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className="p-2 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail slide-over */}
      <AnimatePresence>
        {selectedOrder && (
          <>
            {/* Backdrop */}
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedOrder(null)}
              className="fixed inset-0 bg-black/30 z-40"
            />
            <OrderDetail
              key="detail"
              order={selectedOrder}
              adminId={adminId}
              accessToken={accessToken}
              onClose={() => setSelectedOrder(null)}
              onStatusChange={handleDetailStatusChange}
            />
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export default AdminPage;
