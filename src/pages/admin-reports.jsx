import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell,
} from 'recharts';
import {
  TrendingUp, ShoppingBag, XCircle, Clock, DollarSign,
  Download, Filter, RefreshCw, BarChart2,
} from 'lucide-react';
import {
  getReportSummary, getSalesByProduct, getSalesByCategory,
  getDetailedOrders, downloadPdf, downloadExcel,
} from '../api/reports.js';

const ORDER_STATUSES = ['', 'PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'EXPIRED'];
const PIE_COLORS = ['#16a34a', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];
const STATUS_BADGES = {
  PENDING_PAYMENT: 'bg-yellow-50 text-yellow-700',
  CONFIRMED: 'bg-green-50 text-green-700',
  PROCESSING: 'bg-blue-50 text-blue-700',
  SHIPPED: 'bg-indigo-50 text-indigo-700',
  DELIVERED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-red-50 text-red-700',
  EXPIRED: 'bg-gray-100 text-gray-500',
};
const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: '1px solid #e5e7eb',
  fontSize: 12,
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.06)',
};

function formatCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

function toDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const DATE_PRESETS = [
  { key: 'all', label: 'All time' },
  { key: 'today', label: 'Today' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: 'month', label: 'This month' },
];

function presetRange(key) {
  const today = new Date();
  if (key === 'today') {
    const date = toDateInput(today);
    return { startDate: date, endDate: date };
  }
  if (key === '7d' || key === '30d') {
    const start = new Date(today);
    start.setDate(start.getDate() - (key === '7d' ? 6 : 29));
    return { startDate: toDateInput(start), endDate: toDateInput(today) };
  }
  if (key === 'month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return { startDate: toDateInput(start), endDate: toDateInput(today) };
  }
  return { startDate: '', endDate: '' };
}

function buildAppliedFilters(filters) {
  const applied = {};
  if (filters.startDate) applied.startDate = filters.startDate;
  if (filters.endDate) applied.endDate = filters.endDate;
  if (filters.status) applied.status = filters.status;
  return applied;
}

function SummaryCard({ icon: Icon, title, value, color = 'green', loading, delay = 0 }) {
  const colors = {
    green: 'bg-green-50 text-green-700',
    blue: 'bg-blue-50 text-blue-700',
    yellow: 'bg-yellow-50 text-yellow-700',
    red: 'bg-red-50 text-red-700',
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.25 }}
      whileHover={{ y: -3 }}
      className="bg-white rounded-xl shadow-sm p-5 flex items-center gap-4 transition-shadow hover:shadow-md"
    >
      <div className={`p-3 rounded-full ${colors[color]}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div>
        <p className="text-sm text-gray-500">{title}</p>
        {loading ? (
          <div className="h-6 w-20 bg-gray-200 animate-pulse rounded mt-1" />
        ) : (
          <p className="text-xl font-bold text-gray-900">{value}</p>
        )}
      </div>
    </motion.div>
  );
}

export default function AdminReports() {
  const [filters, setFilters] = useState({ startDate: '', endDate: '', status: '' });
  const [appliedFilters, setAppliedFilters] = useState({});
  const [preset, setPreset] = useState('all');
  const [summary, setSummary] = useState(null);
  const [salesByProduct, setSalesByProduct] = useState([]);
  const [salesByCategory, setSalesByCategory] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(null);

  const fetchData = useCallback(async (f) => {
    setLoading(true);
    setError(null);
    try {
      const [s, sp, sc, o] = await Promise.all([
        getReportSummary(f),
        getSalesByProduct({ ...f, limit: 10 }),
        getSalesByCategory(f),
        getDetailedOrders({ ...f, limit: 20 }),
      ]);
      setSummary(s);
      setSalesByProduct(sp);
      setSalesByCategory(sc);
      setOrders(o.orders ?? []);
    } catch (err) {
      setError(err.message ?? 'Failed to load report data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Defer so loading/state updates happen in a timer callback rather than
    // synchronously inside the effect body.
    const timer = setTimeout(() => fetchData(appliedFilters), 0);
    return () => clearTimeout(timer);
  }, [fetchData, appliedFilters]);

  const handleApplyFilters = () => {
    setAppliedFilters(buildAppliedFilters(filters));
  };

  const handleResetFilters = () => {
    setFilters({ startDate: '', endDate: '', status: '' });
    setPreset('all');
    setAppliedFilters({});
  };

  const handlePreset = (key) => {
    setPreset(key);
    const next = { ...filters, ...presetRange(key) };
    setFilters(next);
    setAppliedFilters(buildAppliedFilters(next));
  };

  const handleExport = async (type) => {
    setExporting(type);
    try {
      if (type === 'pdf') await downloadPdf(appliedFilters);
      else await downloadExcel(appliedFilters);
    } catch (err) {
      setError(`Export failed: ${err.message}`);
    } finally {
      setExporting(null);
    }
  };

  const salesOverTimeData = summary?.salesOverTime?.map(row => ({
    date: new Date(row.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    revenue: (row.revenueCents / 100).toFixed(2),
    orders: row.orders,
  })) ?? [];

  const activeFilterCount =
    (appliedFilters.startDate ? 1 : 0) +
    (appliedFilters.endDate ? 1 : 0) +
    (appliedFilters.status ? 1 : 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Page Header */}
      <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <BarChart2 className="w-7 h-7 text-green-600" />
            <h1 className="text-3xl font-bold text-gray-900">Sales Reports</h1>
          </div>
          <p className="text-gray-500">Administrator dashboard — actual sales data</p>
        </div>
        <button
          type="button"
          onClick={() => fetchData(appliedFilters)}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-colors active:scale-95"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </motion.div>

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm p-5 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5 text-gray-500" />
            <h2 className="font-semibold text-gray-700">Filters</h2>
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                {activeFilterCount} active
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DATE_PRESETS.map(item => (
              <button
                key={item.key}
                type="button"
                onClick={() => handlePreset(item.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all active:scale-95 ${
                  preset === item.key
                    ? 'bg-green-600 text-white'
                    : 'bg-white border border-gray-200 text-gray-600 hover:border-green-300 hover:text-green-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm text-gray-600 mb-1">Start Date</label>
            <input
              type="date"
              value={filters.startDate}
              onChange={e => {
                setFilters(f => ({ ...f, startDate: e.target.value }));
                setPreset('custom');
              }}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">End Date</label>
            <input
              type="date"
              value={filters.endDate}
              onChange={e => {
                setFilters(f => ({ ...f, endDate: e.target.value }));
                setPreset('custom');
              }}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">Order Status</label>
            <select
              value={filters.status}
              onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
            >
              {ORDER_STATUSES.map(s => (
                <option key={s} value={s}>{s || 'All Statuses'}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button
              onClick={handleApplyFilters}
              className="flex-1 bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-green-700 transition-colors active:scale-95"
            >
              Apply
            </button>
            <button
              onClick={handleResetFilters}
              className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors active:scale-95"
              title="Reset filters"
              aria-label="Reset filters"
            >
              <RefreshCw className="w-4 h-4 text-gray-500" />
            </button>
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 mb-8">
        <SummaryCard icon={ShoppingBag} title="Total Orders" value={summary?.totalOrders ?? 0} color="blue" loading={loading} delay={0} />
        <SummaryCard icon={DollarSign} title="Paid Revenue" value={summary ? formatCents(summary.totalRevenueCents) : '$0.00'} color="green" loading={loading} delay={0.05} />
        <SummaryCard icon={TrendingUp} title="Avg Order Value" value={summary ? formatCents(summary.averageOrderValueCents) : '$0.00'} color="green" loading={loading} delay={0.1} />
        <SummaryCard icon={Clock} title="Pending" value={summary?.pendingOrders ?? 0} color="yellow" loading={loading} delay={0.15} />
        <SummaryCard icon={XCircle} title="Cancelled" value={summary?.cancelledOrders ?? 0} color="red" loading={loading} delay={0.2} />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        {/* Sales Over Time */}
        <div className="bg-white rounded-xl shadow-sm p-5 transition-shadow hover:shadow-md">
          <h3 className="font-semibold text-gray-800 mb-4">Revenue Over Time</h3>
          {loading ? (
            <div className="h-48 bg-gray-100 animate-pulse rounded" />
          ) : salesOverTimeData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-gray-400 text-sm">No data for selected period</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={salesOverTimeData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [`$${v}`, 'Revenue']} />
                <Line
                  type="monotone"
                  dataKey="revenue"
                  stroke="#16a34a"
                  strokeWidth={2}
                  dot={false}
                  animationDuration={700}
                  activeDot={{ r: 4, strokeWidth: 0 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Sales by Category Pie */}
        <div className="bg-white rounded-xl shadow-sm p-5 transition-shadow hover:shadow-md">
          <h3 className="font-semibold text-gray-800 mb-4">Sales by Category</h3>
          {loading ? (
            <div className="h-48 bg-gray-100 animate-pulse rounded" />
          ) : salesByCategory.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-gray-400 text-sm">No data</div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={salesByCategory}
                    dataKey="totalRevenueCents"
                    nameKey="categoryName"
                    cx="50%" cy="50%" outerRadius={80}
                    paddingAngle={2}
                    label={({ categoryName }) => categoryName}
                    animationDuration={700}
                  >
                    {salesByCategory.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => formatCents(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {salesByCategory.map((row, i) => (
                  <div key={row.categoryName ?? i} className="flex items-center gap-2 text-xs">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }}
                    />
                    <span className="truncate text-gray-600">{row.categoryName}</span>
                    <span className="ml-auto font-medium text-gray-900">
                      {formatCents(row.totalRevenueCents)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Top Products Bar Chart */}
      <div className="bg-white rounded-xl shadow-sm p-5 mb-8 transition-shadow hover:shadow-md">
        <h3 className="font-semibold text-gray-800 mb-4">Top Products by Revenue</h3>
        {loading ? (
          <div className="h-48 bg-gray-100 animate-pulse rounded" />
        ) : salesByProduct.length === 0 ? (
          <div className="h-48 flex items-center justify-center text-gray-400 text-sm">No product sales data</div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={salesByProduct.slice(0, 8)} margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="productName" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${(v / 100).toFixed(0)}`} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => formatCents(Number(v))} cursor={{ fill: 'rgba(22, 163, 74, 0.06)' }} />
              <Bar dataKey="totalRevenueCents" fill="#16a34a" name="Revenue" radius={[4, 4, 0, 0]} animationDuration={700} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Export Buttons */}
      <div className="flex flex-wrap gap-3 mb-6">
        <button
          onClick={() => handleExport('pdf')}
          disabled={exporting !== null || loading}
          className="flex items-center gap-2 bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50 transition-colors active:scale-95"
        >
          <Download className="w-4 h-4" />
          {exporting === 'pdf' ? 'Generating PDF…' : 'Export PDF'}
        </button>
        <button
          onClick={() => handleExport('excel')}
          disabled={exporting !== null || loading}
          className="flex items-center gap-2 bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-green-800 disabled:opacity-50 transition-colors active:scale-95"
        >
          <Download className="w-4 h-4" />
          {exporting === 'excel' ? 'Generating Excel…' : 'Export Excel'}
        </button>
      </div>

      {/* Orders Table */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden mb-8">
        <div className="p-5 border-b flex items-center justify-between gap-2">
          <h3 className="font-semibold text-gray-800">Recent Orders</h3>
          <span className="text-xs text-gray-400">{orders.length} shown</span>
        </div>
        {loading ? (
          <div className="p-8 text-center">
            <div className="inline-block w-8 h-8 border-4 border-green-600 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : orders.length === 0 ? (
          <div className="p-8 text-center text-gray-400">No orders match the selected filters</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  {['Order ID', 'Date', 'Customer', 'Status', 'Payment', 'Total'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orders.map(order => {
                  const paidPayment = order.payments?.find(p => p.status === 'SUCCEEDED');
                  return (
                    <tr key={order.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 font-mono font-medium text-green-700">
                        #{order.id.slice(-8).toUpperCase()}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {new Date(order.createdAt).toLocaleDateString('en-US')}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">{order.user?.fullName}</div>
                        <div className="text-xs text-gray-400">{order.user?.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_BADGES[order.status] ?? 'bg-gray-100 text-gray-700'}`}>
                          {order.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-medium ${paidPayment ? 'text-green-600' : 'text-gray-400'}`}>
                          {paidPayment ? 'PAID' : order.payments?.[0]?.status ?? 'NONE'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-gray-900">
                        {formatCents(order.totalCents)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
