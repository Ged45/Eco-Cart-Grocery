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
  Package,
  PackageOpen,
  CheckCircle2,
  Activity,
  History,
  Loader2,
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
function OrderDetail({ order, accessToken, onClose, onStatusChange }) {
  const [updatingStatus, setUpdatingStatus] = useState(null);
  const [updateError, setUpdateError] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const nextStatuses = NEXT_STATUSES[order.status] ?? [];

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const loadHistory = useCallback(async () => {
    if (!accessToken) {
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/admin/orders/${order.id}/status-history`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setHistory(Array.isArray(data) ? data : (data.history ?? []));
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [accessToken, order.id]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleStatusChange = async (newStatus) => {
    setUpdatingStatus(newStatus);
    setUpdateError(null);
    try {
      const res = await fetch(`${API_BASE}/orders/${order.id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message ?? `HTTP ${res.status}`);
      }
      const updated = await res.json();
      onStatusChange(updated);
      await loadHistory();
    } catch (err) {
      setUpdateError(err.message);
    } finally {
      setUpdatingStatus(null);
    }
  };

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "tween", duration: 0.25 }}
      className="fixed inset-y-0 right-0 w-full sm:w-[480px] bg-white shadow-2xl z-50 flex flex-col"
      role="dialog"
      aria-label={`Order ${shortId(order.id)} details`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b">
        <div>
          <p className="font-bold text-gray-900">Order #{shortId(order.id)}</p>
          <p className="text-xs text-gray-400 mt-0.5 font-mono">{order.id}</p>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
          aria-label="Close order details"
        >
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
                    disabled={updatingStatus !== null}
                    onClick={() => handleStatusChange(s)}
                    className={`text-xs px-3 py-1.5 rounded-lg border font-medium transition-all disabled:opacity-50 inline-flex items-center gap-1
                      ${STATUS_STYLES[s] ?? "bg-gray-50 border-gray-200 text-gray-600"} hover:opacity-80 active:scale-95`}
                  >
                    {updatingStatus === s && (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    )}
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
          <AnimatePresence>
            {updateError && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-2 text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg"
              >
                {updateError}
              </motion.p>
            )}
          </AnimatePresence>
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

        {/* Activity timeline */}
        <section>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" />
            Activity
          </p>
          {historyLoading ? (
            <div className="flex items-center gap-2 text-xs text-gray-400 bg-gray-50 rounded-lg px-4 py-3">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Loading history…
            </div>
          ) : history.length === 0 ? (
            <p className="text-xs text-gray-400 bg-gray-50 rounded-lg px-4 py-3">
              No status history recorded yet.
            </p>
          ) : (
            <ol className="relative ml-2 space-y-3 border-l border-gray-200 pl-4">
              {history.map((entry, i) => {
                const latest = i === history.length - 1;
                return (
                  <motion.li
                    key={entry.id ?? i}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: Math.min(i * 0.04, 0.4) }}
                    className="relative"
                  >
                    <span
                      className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white ${
                        latest ? "bg-green-600" : "bg-gray-300"
                      }`}
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={entry.toStatus} />
                      <span className="text-[11px] text-gray-400">
                        {new Date(entry.createdAt).toLocaleString()}
                      </span>
                    </div>
                    {entry.note && (
                      <p className="mt-1 text-xs text-gray-600">{entry.note}</p>
                    )}
                  </motion.li>
                );
              })}
            </ol>
          )}
        </section>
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

  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [sweeping, setSweeping] = useState(false);
  const [sweepResult, setSweepResult] = useState(null);
  const [statusCounts, setStatusCounts] = useState({});
  const fetchRef = useRef(0);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Guard — redirect non-admins once session is settled.
  useEffect(() => {
    if (sessionReady && (!isAdmin || !accessToken)) {
      navigate("/login", { replace: true });
    }
  }, [sessionReady, isAdmin, accessToken, navigate]);

  const fetchOrders = useCallback(
    async (pg, status) => {
      if (!accessToken) return;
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
            Authorization: `Bearer ${accessToken}`,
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
    [accessToken],
  );

  const fetchStatusCounts = useCallback(async () => {
    if (!accessToken) return;
    try {
      const entries = await Promise.all(
        STATUS_OPTIONS.filter((s) => s !== "ALL").map(async (s) => {
          const res = await fetch(
            `${API_BASE}/admin/orders?limit=1&status=${s}`,
            { headers: { Authorization: `Bearer ${accessToken}` } },
          );
          if (!res.ok) return [s, null];
          const data = await res.json().catch(() => ({}));
          return [s, typeof data.total === "number" ? data.total : null];
        }),
      );
      setStatusCounts(Object.fromEntries(entries));
    } catch {
      // Counts are optional; the list still works without them.
    }
  }, [accessToken]);

  // Fetch order detail when selected from the list.
  const openDetail = useCallback(
    async (summaryOrder) => {
      if (!accessToken) return;
      try {
        const res = await fetch(
          `${API_BASE}/admin/orders/${summaryOrder.id}`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setSelectedOrder(await res.json());
      } catch {
        // Fall back to showing summary data if detail fetch fails.
        setSelectedOrder(summaryOrder);
      }
    },
    [accessToken],
  );

  const closeDetail = useCallback(() => setSelectedOrder(null), []);

  useEffect(() => {
    if (!isAdmin || !accessToken) return;
    fetchOrders(page, statusFilter);
  }, [fetchOrders, page, statusFilter, isAdmin, accessToken]);

  useEffect(() => {
    if (!isAdmin || !accessToken) return;
    fetchStatusCounts();
  }, [fetchStatusCounts, isAdmin, accessToken]);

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
    fetchStatusCounts();
  };

  const handleRefresh = () => {
    fetchOrders(page, statusFilter);
    fetchStatusCounts();
  };

  const handleSweep = async () => {
    setSweeping(true);
    setSweepResult(null);
    try {
      const res = await fetch(`${API_BASE}/orders/expire-pending`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSweepResult({ ok: true, expired: data.expired });
      fetchOrders(page, statusFilter);
      fetchStatusCounts();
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

  if (!sessionReady) return null;
  if (!isAdmin || !accessToken) return null;

  const statusValues = Object.values(statusCounts);
  const countsReady = statusValues.some((value) => typeof value === "number");
  const sumStatuses = (...statuses) =>
    statuses.reduce((sum, s) => sum + (statusCounts[s] ?? 0), 0);
  const allOrdersCount = countsReady
    ? statusValues.reduce((sum, value) => sum + (value ?? 0), 0)
    : null;

  const statCards = [
    {
      label: "Total orders",
      value: allOrdersCount ?? (loading ? null : total),
      icon: Package,
      tone: "bg-green-50 text-green-700",
    },
    {
      label: "Awaiting payment",
      value: countsReady ? statusCounts.PENDING_PAYMENT ?? 0 : null,
      icon: Clock,
      tone: "bg-yellow-50 text-yellow-700",
    },
    {
      label: "In progress",
      value: countsReady
        ? sumStatuses("CONFIRMED", "PROCESSING", "SHIPPED")
        : null,
      icon: Activity,
      tone: "bg-blue-50 text-blue-700",
    },
    {
      label: "Delivered",
      value: countsReady ? statusCounts.DELIVERED ?? 0 : null,
      icon: CheckCircle2,
      tone: "bg-green-50 text-green-700",
    },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Top bar */}
      <div className="bg-white border-b sticky top-0 z-30 shadow-sm">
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
              {total} order{total !== 1 ? "s" : ""} in the current view
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {/* Expire sweep */}
            <button
              onClick={handleSweep}
              disabled={sweeping}
              className="flex items-center gap-2 px-4 py-2 text-sm border border-yellow-300 text-yellow-700 bg-yellow-50 rounded-lg hover:bg-yellow-100 disabled:opacity-50 transition-colors active:scale-95"
            >
              <Clock className={`w-4 h-4 ${sweeping ? "animate-spin" : ""}`} />
              {sweeping ? "Sweeping…" : "Expire Pending"}
            </button>
            {/* Refresh */}
            <button
              onClick={handleRefresh}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 text-sm border border-gray-200 text-gray-600 bg-white rounded-lg hover:bg-gray-50 disabled:opacity-50 transition-colors active:scale-95"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        </div>

        {/* Stat cards */}
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {statCards.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.05, duration: 0.25 }}
                whileHover={{ y: -3 }}
                className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
              >
                <div className={`rounded-full p-2.5 ${card.tone}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs text-gray-500 sm:text-sm">
                    {card.label}
                  </p>
                  {card.value === null ? (
                    <div className="mt-1 h-6 w-12 animate-pulse rounded bg-gray-200" />
                  ) : (
                    <p className="text-xl font-bold text-gray-900">
                      {card.value}
                    </p>
                  )}
                </div>
              </motion.div>
            );
          })}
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
              <button
                onClick={() => setSweepResult(null)}
                className="shrink-0"
                aria-label="Dismiss sweep result"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Status filter tabs */}
        <div className="flex gap-1.5 flex-wrap mb-5 overflow-x-auto pb-1">
          {STATUS_OPTIONS.map((s) => {
            const active = statusFilter === s;
            const count =
              s === "ALL" ? allOrdersCount : statusCounts[s];
            return (
              <button
                key={s}
                onClick={() => handleStatusFilterChange(s)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all active:scale-95 ${
                  active
                    ? "bg-green-600 text-white"
                    : "bg-white border border-gray-200 text-gray-600 hover:border-green-300 hover:text-green-700"
                }`}
              >
                {s === "ALL" ? "All Statuses" : s}
                {typeof count === "number" && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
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
              <PackageOpen className="w-8 h-8 text-gray-300" />
              <span className="text-sm">No orders found</span>
            </div>
          ) : (
            orders.map((order) => (
              <motion.div
                key={order.id}
                layout
                role="button"
                tabIndex={0}
                aria-label={`Open order ${shortId(order.id)}`}
                onClick={() => openDetail(order)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openDetail(order);
                  }
                }}
                className="group grid grid-cols-1 md:grid-cols-[2fr_1.5fr_1fr_1fr_1fr_1.5fr] gap-2 md:gap-4 items-center px-5 py-4 border-b last:border-b-0 hover:bg-gray-50 focus:outline-none focus:bg-green-50/40 cursor-pointer transition-colors"
              >
                {/* Order id */}
                <div className="flex items-center gap-2 min-w-0">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-sm text-gray-900">
                      #{shortId(order.id)}
                    </p>
                    <p className="text-xs text-gray-400 truncate">
                      {order.id}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-300 opacity-0 -translate-x-1 transition-all group-hover:opacity-100 group-hover:translate-x-0 shrink-0" />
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
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className="p-2 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label="Next page"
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
              onClick={closeDetail}
              className="fixed inset-0 bg-black/30 backdrop-blur-[2px] z-40"
            />
            <OrderDetail
              key="detail"
              order={selectedOrder}
              accessToken={accessToken}
              onClose={closeDetail}
              onStatusChange={handleDetailStatusChange}
            />
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export default AdminPage;
