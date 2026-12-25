import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserCheck,
  UserX,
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

export function AdminProducts() {
  const { accessToken } = useAuth();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(emptyProduct);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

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
          className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>
      <PanelError message={error} />
      {message && (
        <p className="mb-4 rounded-lg bg-green-50 px-4 py-2 text-sm text-green-700">
          {message}
        </p>
      )}

      <form
        onSubmit={handleSubmit}
        className="mb-8 grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-white p-5 md:grid-cols-4"
      >
        <h2 className="text-sm font-semibold text-gray-700 md:col-span-4">
          {form.id ? "Edit product" : "Add product"}
        </h2>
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
            className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving…" : form.id ? "Save changes" : "Create product"}
          </button>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm({ ...emptyProduct, categoryId: form.categoryId })}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600"
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>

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
                    Loading products…
                  </td>
                </tr>
              ) : (
                products.map((product) => (
                  <tr key={product.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{product.name}</p>
                      <p className="text-xs text-gray-400">{product.unit}</p>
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
                          className="rounded border border-gray-200 px-2 py-0.5 text-xs"
                        >
                          −
                        </button>
                        <span className="w-8 text-center">{product.stock}</span>
                        <button
                          type="button"
                          onClick={() => adjust(product, 10)}
                          className="rounded border border-gray-200 px-2 py-0.5 text-xs"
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
                          className="rounded-lg border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(product)}
                          className="rounded-lg border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50"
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
      <h1 className="mb-1 text-2xl font-bold text-gray-900">Category Management</h1>
      <p className="mb-6 text-sm text-gray-500">
        Organise the product catalogue into grocery categories.
      </p>
      <PanelError message={error} />
      {message && (
        <p className="mb-4 rounded-lg bg-green-50 px-4 py-2 text-sm text-green-700">
          {message}
        </p>
      )}
      <form
        onSubmit={submit}
        className="mb-6 flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4 sm:flex-row"
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Category name"
          className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="flex items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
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
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600"
          >
            Cancel
          </button>
        )}
      </form>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((category) => (
          <div
            key={category.id}
            className="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-4"
          >
            <div>
              <p className="font-medium text-gray-900">{category.name}</p>
              <p className="text-xs text-gray-400">
                {category.productCount ?? 0} products · {category.slug}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing(category);
                  setName(category.name);
                }}
                className="rounded-lg border border-gray-200 px-2 py-1 text-xs text-gray-600"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => remove(category)}
                className="rounded-lg border border-red-200 px-2 py-1 text-red-600"
                aria-label={`Delete ${category.name}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}

// ── Payments overview ───────────────────────────────────────────────────────

export function AdminPayments() {
  const { accessToken } = useAuth();
  const [report, setReport] = useState(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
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
            className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Apply
          </button>
        </div>
      </div>
      <PanelError message={error} />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-4">
        {["SUCCEEDED", "FAILED", "PENDING"].map((status) => (
          <div
            key={status}
            className="rounded-xl border border-gray-200 bg-white p-4"
          >
            <p className="text-xs font-semibold uppercase text-gray-500">
              {status}
            </p>
            <p className="mt-1 text-2xl font-bold text-gray-900">
              {byStatus[status]?.count ?? 0}
            </p>
            <p className="text-sm text-gray-500">
              {formatCents(byStatus[status]?.amountCents ?? 0)}
            </p>
          </div>
        ))}
        <div className="rounded-xl border border-green-200 bg-green-50 p-4">
          <p className="text-xs font-semibold uppercase text-green-700">
            Success rate
          </p>
          <p className="mt-1 text-2xl font-bold text-green-800">
            {report?.successRate ?? 0}%
          </p>
          <p className="text-sm text-green-700">
            {report?.ordersInRange ?? 0} orders in range
          </p>
        </div>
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
                    Loading payments…
                  </td>
                </tr>
              ) : (report?.recentPayments ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                    No payment transactions found.
                  </td>
                </tr>
              ) : (
                report.recentPayments.map((payment) => (
                  <tr key={payment.id}>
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

  return (
    <AdminShell title="Users">
      <h1 className="mb-1 text-2xl font-bold text-gray-900">User Accounts</h1>
      <p className="mb-6 text-sm text-gray-500">
        Manage customer and administrator roles and account status.
      </p>
      <PanelError message={error} />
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
              {users.map((account) => (
                <tr key={account.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{account.fullName}</p>
                    <p className="text-xs text-gray-400">{account.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={account.role}
                      onChange={(e) =>
                        update(account.id, { role: e.target.value })
                      }
                      className="rounded-lg border border-gray-200 px-2 py-1 text-xs"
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
                    <button
                      type="button"
                      disabled={account.id === currentUser?.id}
                      onClick={() =>
                        update(account.id, { isActive: !account.isActive })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1 text-xs text-gray-600 disabled:opacity-40"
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
                  </td>
                </tr>
              ))}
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
    setMessage("");
    setError("");
    try {
      await adminApi.processOutbox(accessToken);
      setMessage("Pending events processed.");
      await load();
    } catch (err) {
      setError(err.message || "Unable to process outbox events.");
    }
  };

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
          className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
        >
          <Boxes className="h-4 w-4" />
          Process pending events
        </button>
      </div>
      <PanelError message={error} />
      {message && (
        <p className="mb-4 rounded-lg bg-green-50 px-4 py-2 text-sm text-green-700">
          {message}
        </p>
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
              className="rounded-lg border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50"
            >
              Retry email
            </button>
          )}
        />
      </div>
    </AdminShell>
  );
}
