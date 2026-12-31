import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Tags,
  Trash2,
  TrendingUp,
  UserCheck,
  UserX,
  X,
  XCircle,
} from "lucide-react";
import AdminShell from "../components/AdminShell";
import NotificationList from "../components/NotificationList";
import { useAuth } from "../context/AuthContext";
import {
  adminApi,
  fetchPublicJson,
  reportsApi,
} from "../api/client";

function PanelError({ message }) {
  if (!message) return null;
  return (
    <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      {message}
    </div>
  );
}

function PanelMessage({ message }) {
  if (!message) return null;
  return (
    <p className="mb-4 rounded-lg bg-green-50 px-4 py-2 text-sm text-green-700">
      {message}
    </p>
  );
}

function FilterChip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all active:scale-95 ${
        active
          ? "bg-green-600 text-white"
          : "border border-gray-200 bg-white text-gray-600 hover:border-green-300 hover:text-green-700"
      }`}
    >
      {children}
    </button>
  );
}

function CountBadge({ active, children }) {
  return (
    <span
      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
        active ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
      }`}
    >
      {children}
    </span>
  );
}

function SearchInput({ value, onChange, placeholder }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-gray-200 py-2 pl-9 pr-8 text-sm sm:w-64"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-600"
          aria-label="Clear search"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function formatCents(cents) {
  return `$${(Number(cents ?? 0) / 100).toFixed(2)}`;
}

// ── Products ────────────────────────────────────────────────────────────────

const emptyProduct = {
  id: null,
  name: "",
  categoryId: "",
  unit: "lb",
  price: "",
  stock: 0,
  description: "",
  imageUrl: "",
  organic: false,
  isActive: true,
};

const PRODUCT_FILTERS = [
  { key: "all", label: "All", match: () => true },
  { key: "active", label: "Active", match: (p) => p.isActive },
  {
    key: "low",
    label: "Low stock",
    match: (p) => p.isActive && p.stock > 0 && p.stock <= 10,
  },
  { key: "out", label: "Out of stock", match: (p) => p.stock === 0 },
  { key: "inactive", label: "Inactive", match: (p) => !p.isActive },
];

export function AdminProducts() {
  const { accessToken } = useAuth();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(emptyProduct);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const formRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [productData, categoryData] = await Promise.all([
        fetchPublicJson("/products?limit=100&includeInactive=true"),
        fetchPublicJson("/categories"),
      ]);
      setProducts(productData.items ?? []);
      setCategories(categoryData ?? []);
      setForm((prev) =>
        prev.categoryId || !categoryData?.[0]?.id
          ? prev
          : { ...prev, categoryId: categoryData[0].id }
      );
    } catch (err) {
      setError(err.message || "Unable to load the catalogue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const startEdit = (product) => {
    setMessage("");
    setForm({
      id: product.id,
      name: product.name,
      categoryId: product.categoryId,
      unit: product.unit,
      price: (product.priceCents / 100).toFixed(2),
      stock: product.stock,
      description: product.description ?? "",
      imageUrl: product.imageUrl ?? "",
      organic: product.organic,
      isActive: product.isActive,
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const priceCents = Math.round(Number(form.price) * 100);
      if (!form.name.trim() || !form.categoryId || !Number.isFinite(priceCents) || priceCents < 0) {
        throw new Error("Name, category, and a valid non-negative price are required.");
      }
      const payload = {
        name: form.name.trim(),
        categoryId: form.categoryId,
        unit: form.unit.trim(),
        priceCents,
        stock: Number(form.stock),
        description: form.description.trim() || undefined,
        imageUrl: form.imageUrl.trim() || undefined,
        organic: form.organic,
        isActive: form.isActive,
      };
      if (form.id) {
        await adminApi.updateProduct(accessToken, form.id, payload);
        setMessage("Product updated.");
      } else {
        await adminApi.createProduct(accessToken, payload);
        setMessage("Product created.");
      }
      setForm((prev) => ({ ...emptyProduct, categoryId: prev.categoryId }));
      await load();
    } catch (err) {
      setError(err.message || "Unable to save the product.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product) => {
    if (!window.confirm(`Delete "${product.name}"?`)) return;
    setError("");
    try {
      await adminApi.deleteProduct(accessToken, product.id);
      setMessage("Product deleted.");
      await load();
    } catch (err) {
      setError(err.message || "Unable to delete the product.");
    }
  };

  const adjust = async (product, delta) => {
    setError("");
    try {
      await adminApi.adjustStock(accessToken, product.id, delta, "admin_ui");
      await load();
    } catch (err) {
      setError(err.message || "Unable to adjust stock.");
    }
  };

  const filterCounts = useMemo(
    () =>
      Object.fromEntries(
        PRODUCT_FILTERS.map((f) => [
          f.key,
          products.filter(f.match).length,
        ])
      ),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filter = PRODUCT_FILTERS.find((f) => f.key === stockFilter) ?? PRODUCT_FILTERS[0];
    return products.filter((product) => {
      if (!filter.match(product)) return false;
      if (!query) return true;
      return [product.name, product.unit, product.category?.name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [products, search, stockFilter]);

  return (
    <AdminShell title="Products">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Product Management</h1>
          <p className="text-sm text-gray-500">
            Create, edit, delete, and adjust stock for catalogue products.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 transition-colors active:scale-95"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>
      <PanelError message={error} />
      <PanelMessage message={message} />

      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className={`mb-6 grid scroll-mt-32 grid-cols-1 gap-3 rounded-xl border bg-white p-5 transition-colors md:grid-cols-4 ${
          form.id ? "border-green-300 ring-2 ring-green-100" : "border-gray-200"
        }`}
      >
        <div className="flex items-center justify-between gap-2 md:col-span-4">
          <h2 className="text-sm font-semibold text-gray-700">
            {form.id ? (
              <span className="flex items-center gap-2">
                Edit product
                <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                  {form.name}
                </span>
              </span>
            ) : (
              "Add product"
            )}
          </h2>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm({ ...emptyProduct, categoryId: form.categoryId })}
              className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              aria-label="Cancel edit"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <input
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Product name"
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
        />
        <select
          value={form.categoryId}
          onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
        >
          <option value="">Select category</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <input
          value={form.unit}
          onChange={(e) => setForm({ ...form, unit: e.target.value })}
          placeholder="Unit (lb, pack)"
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
        />
        <input
          value={form.price}
          onChange={(e) => setForm({ ...form, price: e.target.value })}
          type="number"
          step="0.01"
          min="0"
          placeholder="Price in USD"
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
        />
        <input
          value={form.stock}
          onChange={(e) => setForm({ ...form, stock: e.target.value })}
          type="number"
          min="0"
          placeholder="Stock"
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
        />
        <input
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Description"
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm md:col-span-2"
        />
        <input
          value={form.imageUrl}
          onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
          placeholder="Image URL"
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
        />
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={form.organic}
            onChange={(e) => setForm({ ...form, organic: e.target.checked })}
          />
          Organic
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
          />
          Active
        </label>
        <div className="flex gap-2 md:col-span-4">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50 transition-colors active:scale-95"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving…" : form.id ? "Save changes" : "Create product"}
          </button>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm({ ...emptyProduct, categoryId: form.categoryId })}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {PRODUCT_FILTERS.map((filter) => (
            <FilterChip
              key={filter.key}
              active={stockFilter === filter.key}
              onClick={() => setStockFilter(filter.key)}
            >
              {filter.label}
              <CountBadge active={stockFilter === filter.key}>
                {filterCounts[filter.key] ?? 0}
              </CountBadge>
            </FilterChip>
          ))}
        </div>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search products…"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3 text-left">Product</th>
                <th className="px-4 py-3 text-left">Category</th>
                <th className="px-4 py-3 text-right">Price</th>
                <th className="px-4 py-3 text-center">Stock</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                    <span className="inline-flex items-center gap-2">
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      Loading products…
                    </span>
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                    {products.length === 0
                      ? "No products yet. Add the first product above."
                      : "No products match your search or filter."}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => (
                  <tr
                    key={product.id}
                    className={`transition-colors hover:bg-gray-50 ${
                      form.id === product.id ? "bg-green-50/60" : ""
                    }`}
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{product.name}</p>
                      <p className="text-xs text-gray-400">
                        {product.unit}
                        {product.organic ? " · organic" : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {product.category?.name}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {formatCents(product.priceCents)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => adjust(product, -1)}
                          disabled={product.stock <= 0}
                          className="rounded border border-gray-200 px-2 py-0.5 text-xs hover:bg-gray-50 disabled:opacity-40 transition-colors active:scale-95"
                          aria-label={`Decrease stock for ${product.name}`}
                        >
                          −
                        </button>
                        <span
                          className={`w-8 text-center ${
                            product.stock === 0
                              ? "font-semibold text-red-600"
                              : product.stock <= 10
                                ? "font-semibold text-amber-600"
                                : ""
                          }`}
                        >
                          {product.stock}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjust(product, 10)}
                          className="rounded border border-gray-200 px-2 py-0.5 text-xs hover:bg-gray-50 transition-colors active:scale-95"
                          aria-label={`Increase stock for ${product.name}`}
                        >
                          +10
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-medium ${
                          product.isActive
                            ? "bg-green-50 text-green-700"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        {product.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(product)}
                          className="rounded-lg border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50 transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(product)}
                          className="rounded-lg border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50 transition-colors"
                          aria-label={`Delete ${product.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}

// ── Categories ──────────────────────────────────────────────────────────────

export function AdminCategories() {
  const { accessToken } = useAuth();
  const [categories, setCategories] = useState([]);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setCategories((await fetchPublicJson("/categories")) ?? []);
    } catch (err) {
      setError(err.message || "Unable to load categories.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const slugify = (value) =>
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim()) return;
    setError("");
    setMessage("");
    try {
      if (editing) {
        await adminApi.updateCategory(accessToken, editing.id, {
          name: name.trim(),
          slug: slugify(name),
        });
        setMessage("Category updated.");
      } else {
        await adminApi.createCategory(accessToken, {
          name: name.trim(),
          slug: slugify(name),
        });
        setMessage("Category created.");
      }
      setName("");
      setEditing(null);
      await load();
    } catch (err) {
      setError(err.message || "Unable to save the category.");
    }
  };

  const remove = async (category) => {
    if (!window.confirm(`Delete category "${category.name}"?`)) return;
    setError("");
    try {
      await adminApi.deleteCategory(accessToken, category.id);
      setMessage("Category deleted.");
      await load();
    } catch (err) {
      setError(err.message || "Unable to delete the category.");
    }
  };

  return (
    <AdminShell title="Categories">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="mb-1 text-2xl font-bold text-gray-900">Category Management</h1>
          <p className="text-sm text-gray-500">
            Organise the product catalogue into grocery categories.
          </p>
        </div>
        <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
          {categories.length} categor{categories.length === 1 ? "y" : "ies"}
        </span>
      </div>
      <PanelError message={error} />
      <PanelMessage message={message} />
      <form
        onSubmit={submit}
        className={`mb-6 flex flex-col gap-2 rounded-xl border bg-white p-4 transition-colors sm:flex-row ${
          editing ? "border-green-300 ring-2 ring-green-100" : "border-gray-200"
        }`}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={editing ? `Editing "${editing.name}"` : "Category name"}
          className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="flex items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50 transition-colors active:scale-95"
        >
          <Plus className="h-4 w-4" />
          {editing ? "Save category" : "Add category"}
        </button>
        {editing && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setName("");
            }}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
          >
            Cancel
          </button>
        )}
      </form>
      {categories.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          No categories yet. Add the first category above.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category, index) => (
            <motion.div
              key={category.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(index * 0.03, 0.3), duration: 0.2 }}
              whileHover={{ y: -3 }}
              className={`flex items-center justify-between gap-3 rounded-xl border bg-white p-4 transition-shadow hover:shadow-md ${
                editing?.id === category.id
                  ? "border-green-300 ring-2 ring-green-100"
                  : "border-gray-200"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-700">
                  <Tags className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900">{category.name}</p>
                  <p className="truncate text-xs text-gray-400">
                    {category.productCount ?? 0} product
                    {category.productCount === 1 ? "" : "s"} · {category.slug}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(category);
                    setName(category.name);
                  }}
                  className="rounded-lg border border-gray-200 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => remove(category)}
                  className="rounded-lg border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50 transition-colors"
                  aria-label={`Delete ${category.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </AdminShell>
  );
}

// ── Payments overview ───────────────────────────────────────────────────────

const PAYMENT_STATUSES = [
  { key: "SUCCEEDED", label: "Succeeded", icon: CheckCircle2, tone: "bg-green-50 text-green-700" },
  { key: "FAILED", label: "Failed", icon: XCircle, tone: "bg-red-50 text-red-700" },
  { key: "PENDING", label: "Pending", icon: Clock, tone: "bg-yellow-50 text-yellow-700" },
];

export function AdminPayments() {
  const { accessToken } = useAuth();
  const [report, setReport] = useState(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setReport(
        await reportsApi.payments(accessToken, { startDate: from, endDate: to })
      );
    } catch (err) {
      setError(err.message || "Unable to load payment transactions.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const byStatus = report?.byStatus ?? {};
  const recentPayments = useMemo(
    () => report?.recentPayments ?? [],
    [report]
  );
  const successRate = Number(report?.successRate ?? 0);

  const paymentCounts = useMemo(
    () =>
      recentPayments.reduce(
        (acc, payment) => {
          acc.ALL += 1;
          acc[payment.status] = (acc[payment.status] ?? 0) + 1;
          return acc;
        },
        { ALL: 0 }
      ),
    [recentPayments]
  );

  const filteredPayments =
    statusFilter === "ALL"
      ? recentPayments
      : recentPayments.filter((payment) => payment.status === statusFilter);

  return (
    <AdminShell title="Payments">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Payment Transactions
          </h1>
          <p className="text-sm text-gray-500">
            Sandbox payment overview with success and failure totals.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-gray-500">
            From
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="block rounded-lg border border-gray-200 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs text-gray-500">
            To
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="block rounded-lg border border-gray-200 px-3 py-2 text-sm"
            />
          </label>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50 transition-colors active:scale-95"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Apply
          </button>
        </div>
      </div>
      <PanelError message={error} />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PAYMENT_STATUSES.map((status, index) => {
          const Icon = status.icon;
          return (
            <motion.div
              key={status.key}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05, duration: 0.25 }}
              whileHover={{ y: -3 }}
              className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase text-gray-500">
                  {status.label}
                </p>
                <span className={`rounded-full p-2 ${status.tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-1 text-2xl font-bold text-gray-900">
                {byStatus[status.key]?.count ?? 0}
              </p>
              <p className="text-sm text-gray-500">
                {formatCents(byStatus[status.key]?.amountCents ?? 0)}
              </p>
            </motion.div>
          );
        })}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.25 }}
          whileHover={{ y: -3 }}
          className="rounded-xl border border-green-200 bg-green-50 p-4 shadow-sm transition-shadow hover:shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase text-green-700">
              Success rate
            </p>
            <span className="rounded-full bg-white/70 p-2 text-green-700">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-1 text-2xl font-bold text-green-800">
            {successRate}%
          </p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-green-100">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, Math.max(0, successRate))}%` }}
              transition={{ duration: 0.6, ease: "easeOut" }}
              className="h-full rounded-full bg-green-600"
            />
          </div>
          <p className="mt-1.5 text-sm text-green-700">
            {report?.ordersInRange ?? 0} orders in range
          </p>
        </motion.div>
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        <FilterChip
          active={statusFilter === "ALL"}
          onClick={() => setStatusFilter("ALL")}
        >
          All transactions
          <CountBadge active={statusFilter === "ALL"}>
            {paymentCounts.ALL}
          </CountBadge>
        </FilterChip>
        {PAYMENT_STATUSES.map((status) => (
          <FilterChip
            key={status.key}
            active={statusFilter === status.key}
            onClick={() => setStatusFilter(status.key)}
          >
            {status.label}
            <CountBadge active={statusFilter === status.key}>
              {paymentCounts[status.key] ?? 0}
            </CountBadge>
          </FilterChip>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3 text-left">Transaction</th>
                <th className="px-4 py-3 text-left">Customer</th>
                <th className="px-4 py-3 text-left">Order</th>
                <th className="px-4 py-3 text-left">Provider</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-left">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                    <span className="inline-flex items-center gap-2">
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      Loading payments…
                    </span>
                  </td>
                </tr>
              ) : filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                    {recentPayments.length === 0
                      ? "No payment transactions found."
                      : "No transactions match this status filter."}
                  </td>
                </tr>
              ) : (
                filteredPayments.map((payment) => (
                  <tr key={payment.id} className="transition-colors hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs">
                      {payment.providerRef ?? payment.id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-gray-900">
                        {payment.order?.user?.fullName ?? "—"}
                      </p>
                      <p className="text-xs text-gray-400">
                        {payment.order?.user?.email}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      #{payment.orderId?.slice(0, 8).toUpperCase()}
                    </td>
                    <td className="px-4 py-3 capitalize">{payment.provider}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-medium ${
                          payment.status === "SUCCEEDED"
                            ? "bg-green-50 text-green-700"
                            : payment.status === "FAILED"
                              ? "bg-red-50 text-red-700"
                              : "bg-yellow-50 text-yellow-700"
                        }`}
                      >
                        {payment.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {formatCents(payment.amountCents)}
                    </td>
                    <td className="px-4 py-3 text-gray-500">
                      {new Date(payment.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}

// ── Users ───────────────────────────────────────────────────────────────────

export function AdminUsers() {
  const { accessToken, user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [deletingId, setDeletingId] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setUsers((await adminApi.listUsers(accessToken)) ?? []);
    } catch (err) {
      setError(err.message || "Unable to load users.");
    }
  }, [accessToken]);

  useEffect(() => {
    load();
  }, [load]);

  const update = async (userId, payload) => {
    setError("");
    try {
      await adminApi.updateUser(accessToken, userId, payload);
      await load();
    } catch (err) {
      setError(err.message || "Unable to update the user.");
    }
  };

  const remove = async (account) => {
    const confirmed = window.confirm(
      `Delete ${account.fullName || account.email}? This also deletes their orders and cannot be undone.`
    );
    if (!confirmed) return;
    setError("");
    setDeletingId(account.id);
    try {
      await adminApi.deleteUser(accessToken, account.id);
      await load();
    } catch (err) {
      setError(err.message || "Unable to delete the user.");
    } finally {
      setDeletingId(null);
    }
  };

  const roleCounts = useMemo(
    () => ({
      ALL: users.length,
      CUSTOMER: users.filter((u) => u.role === "CUSTOMER").length,
      ADMIN: users.filter((u) => u.role === "ADMIN").length,
    }),
    [users]
  );

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((account) => {
      if (roleFilter !== "ALL" && account.role !== roleFilter) return false;
      if (!query) return true;
      return [account.fullName, account.email]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [users, roleFilter, search]);

  return (
    <AdminShell title="Users">
      <div className="mb-6">
        <h1 className="mb-1 text-2xl font-bold text-gray-900">User Accounts</h1>
        <p className="text-sm text-gray-500">
          Manage customer and administrator roles and account status.
        </p>
      </div>
      <PanelError message={error} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: "ALL", label: "All users" },
            { key: "CUSTOMER", label: "Customers" },
            { key: "ADMIN", label: "Admins" },
          ].map((item) => (
            <FilterChip
              key={item.key}
              active={roleFilter === item.key}
              onClick={() => setRoleFilter(item.key)}
            >
              {item.label}
              <CountBadge active={roleFilter === item.key}>
                {roleCounts[item.key] ?? 0}
              </CountBadge>
            </FilterChip>
          ))}
        </div>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search name or email…"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3 text-left">User</th>
                <th className="px-4 py-3 text-left">Role</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-gray-400">
                    {users.length === 0
                      ? "No user accounts found."
                      : "No users match your search or filter."}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((account) => {
                  const initial = (account.fullName || account.email || "?")
                    .trim()
                    .charAt(0)
                    .toUpperCase();
                  return (
                    <tr key={account.id} className="transition-colors hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                              account.role === "ADMIN"
                                ? "bg-green-100 text-green-700"
                                : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {initial}
                          </span>
                          <div className="min-w-0">
                            <p className="font-medium text-gray-900">
                              {account.fullName}
                              {account.id === currentUser?.id && (
                                <span className="ml-2 rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-medium text-green-700">
                                  You
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-gray-400">{account.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={account.role}
                          disabled={account.id === currentUser?.id}
                          onChange={(e) =>
                            update(account.id, { role: e.target.value })
                          }
                          className="rounded-lg border border-gray-200 px-2 py-1 text-xs disabled:opacity-50"
                        >
                          <option value="CUSTOMER">CUSTOMER</option>
                          <option value="ADMIN">ADMIN</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium ${
                            account.isActive
                              ? "bg-green-50 text-green-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {account.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={
                              account.id === currentUser?.id ||
                              deletingId === account.id
                            }
                            onClick={() =>
                              update(account.id, { isActive: !account.isActive })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-colors"
                          >
                            {account.isActive ? (
                              <>
                                <UserX className="h-3.5 w-3.5" /> Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" /> Activate
                              </>
                            )}
                          </button>
                          {account.id !== currentUser?.id && (
                            <button
                              type="button"
                              disabled={deletingId === account.id}
                              onClick={() => remove(account)}
                              aria-label={`Delete ${account.email}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              {deletingId === account.id
                                ? "Deleting…"
                                : "Delete"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}

// ── Notifications ───────────────────────────────────────────────────────────

export function AdminNotifications() {
  const { accessToken } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminApi.listNotifications(accessToken, 1);
      setNotifications(data.notifications ?? []);
    } catch (err) {
      setError(err.message || "Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    load();
  }, [load]);

  const processOutbox = async () => {
    setProcessing(true);
    setMessage("");
    setError("");
    try {
      await adminApi.processOutbox(accessToken);
      setMessage("Pending events processed.");
      await load();
    } catch (err) {
      setError(err.message || "Unable to process outbox events.");
    } finally {
      setProcessing(false);
    }
  };

  const unreadCount = notifications.filter((item) => !item.readAt).length;

  return (
    <AdminShell title="Notifications">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Notification History
          </h1>
          <p className="text-sm text-gray-500">
            Review customer notifications and retry failed email delivery.
          </p>
        </div>
        <button
          type="button"
          onClick={processOutbox}
          disabled={processing}
          className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50 transition-colors active:scale-95"
        >
          <Boxes className={`h-4 w-4 ${processing ? "animate-pulse" : ""}`} />
          {processing ? "Processing…" : "Process pending events"}
        </button>
      </div>
      <PanelError message={error} />
      <PanelMessage message={message} />
      {!loading && notifications.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-green-50 px-3 py-1 font-medium text-green-700">
            {unreadCount} unread
          </span>
          <span className="rounded-full bg-gray-100 px-3 py-1 font-medium text-gray-600">
            {notifications.length - unreadCount} read
          </span>
        </div>
      )}
      <div className="rounded-xl border border-gray-200 bg-white p-5">
        <NotificationList
          notifications={notifications}
          loading={loading}
          error={error}
          onRefresh={load}
          showUser
          emptyText="No notifications have been sent yet."
          renderActions={(item) => (
            <button
              type="button"
              onClick={async () => {
                try {
                  await adminApi.retryNotification(accessToken, item.id);
                  setMessage("Email retry sent.");
                } catch (err) {
                  setError(err.message || "Unable to retry email.");
                }
              }}
              className="rounded-lg border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50 transition-colors"
            >
              Retry email
            </button>
          )}
        />
      </div>
    </AdminShell>
  );
}
