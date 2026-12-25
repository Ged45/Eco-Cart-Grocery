import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  User,
  Package,
  Heart,
  Settings,
  MapPin,
  CreditCard,
  Bell,
  LogOut,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";

export function Account() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(
    searchParams.get("tab") || "profile",
  );
  const { favoriteItems, removeFavorite, orders, cancelOrder } = useCart();
  const { user, logout, updateUser } = useAuth();

  const [profileForm, setProfileForm] = useState({
    firstName: user?.firstName || "",
    lastName: user?.lastName || "",
    email: user?.email || "",
    phone: user?.phone || "",
  });

  useEffect(() => {
    if (user) {
      setProfileForm({
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        email: user.email || "",
        phone: user.phone || "",
      });
    }
  }, [user]);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const handleSaveProfile = (event) => {
    event.preventDefault();
    updateUser({
      firstName: profileForm.firstName,
      lastName: profileForm.lastName,
      email: profileForm.email,
      phone: profileForm.phone,
      fullName: `${profileForm.firstName} ${profileForm.lastName}`,
    });
  };

  const tabs = [
    { id: "profile", label: "Profile", icon: User },
    { id: "orders", label: "Orders", icon: Package },
    { id: "favorites", label: "Favorites", icon: Heart },
    { id: "addresses", label: "Addresses", icon: MapPin },
    { id: "payment", label: "Payment", icon: CreditCard },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const addressList = [
    {
      id: "home",
      title: "Home Address",
      name: user?.fullName || "John Doe",
      address: "123 Greenway Avenue, Apt 4B",
      city: "San Francisco, CA 94107",
      phone: user?.phone || "+1 (555) 123-4567",
    },
    {
      id: "work",
      title: "Work Address",
      name: user?.fullName || "John Doe",
      address: "456 Market Street, Floor 12",
      city: "San Francisco, CA 94111",
      phone: user?.phone || "+1 (555) 987-6543",
    },
  ];

  const paymentList = [
    {
      id: "visa",
      label: "Visa",
      details: "**** **** **** 4821",
      expires: "09/28",
      cardholder: user?.fullName || "John Doe",
    },
    {
      id: "paypal",
      label: "PayPal",
      details: user?.email || "john.doe@email.com",
      expires: "Connected",
      cardholder: "PayPal Account",
    },
  ];

  const settingsList = [
    {
      id: "newsletter",
      label: "Email Newsletter",
      description: "Receive updates about promotions and new products.",
      value: "Subscribed",
    },
    {
      id: "sms_alerts",
      label: "SMS Alerts",
      description: "Get shipping and order notifications by text message.",
      value: "Enabled",
    },
    {
      id: "saved_addresses",
      label: "Saved Addresses",
      description: "Manage locations used for fast checkout.",
      value: "2 saved",
    },
    {
      id: "payment_methods",
      label: "Payment Methods",
      description: "Manage your saved cards and wallets.",
      value: "2 methods",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <h1 className="text-3xl font-bold text-gray-900 mb-2">My Account</h1>
        <p className="text-gray-600">
          Manage your profile, orders, and preferences
        </p>
      </motion.div>

      <div className="grid lg:grid-cols-4 gap-8">
        {/* Sidebar */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="lg:col-span-1"
        >
          <div className="bg-white rounded-xl shadow-md p-4 space-y-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;

              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${
                    activeTab === tab.id
                      ? "bg-green-100 text-green-700"
                      : "text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="font-medium">{tab.label}</span>
                </button>
              );
            })}

            {/* Logout */}
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-red-600 hover:bg-red-50 transition-all"
            >
              <LogOut className="w-5 h-5" />
              <span className="font-medium">Logout</span>
            </button>
          </div>
        </motion.div>

        {/* Content */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="lg:col-span-3"
        >
          <div className="bg-white rounded-xl shadow-md p-8">
            {/* PROFILE */}
            {activeTab === "profile" && (
              <div>
                <h2 className="text-2xl font-bold mb-6">Profile Information</h2>

                <div className="space-y-6">
                  <div className="flex items-center gap-6 mb-8">
                    <div className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center">
                      <User className="w-12 h-12 text-green-600" />
                    </div>

                    <div>
                      <h3 className="text-xl font-bold">
                        {user?.fullName || "User"}
                      </h3>
                      <p className="text-gray-600">
                        {user?.email || "user@email.com"}
                      </p>
                      <button className="text-green-600 text-sm mt-2">
                        Change Profile Picture
                      </button>
                    </div>
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    <input
                      type="text"
                      value={profileForm.firstName}
                      onChange={(e) =>
                        setProfileForm((prev) => ({
                          ...prev,
                          firstName: e.target.value,
                        }))
                      }
                      placeholder="First Name"
                      className="input"
                    />
                    <input
                      type="text"
                      value={profileForm.lastName}
                      onChange={(e) =>
                        setProfileForm((prev) => ({
                          ...prev,
                          lastName: e.target.value,
                        }))
                      }
                      placeholder="Last Name"
                      className="input"
                    />
                    <input
                      type="email"
                      value={profileForm.email}
                      onChange={(e) =>
                        setProfileForm((prev) => ({
                          ...prev,
                          email: e.target.value,
                        }))
                      }
                      placeholder="Email"
                      className="input"
                    />
                    <input
                      type="tel"
                      value={profileForm.phone}
                      onChange={(e) =>
                        setProfileForm((prev) => ({
                          ...prev,
                          phone: e.target.value,
                        }))
                      }
                      placeholder="Phone"
                      className="input"
                    />
                  </div>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={handleSaveProfile}
                    className="w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-lg font-semibold"
                  >
                    Save Changes
                  </motion.button>
                </div>
              </div>
            )}

            {/* ORDERS */}
            {activeTab === "orders" && (
              <div>
                <h2 className="text-2xl font-bold mb-6">Order History</h2>

                {orders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-500">
                    <p className="text-lg font-medium mb-2">No orders yet</p>
                    <p>Place an order from checkout to see it here.</p>
                  </div>
                ) : (
                  orders.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      onCancel={cancelOrder}
                    />
                  ))
                )}
              </div>
            )}

            {/* FAVORITES */}
            {activeTab === "favorites" && (
              <div>
                <h2 className="text-2xl font-bold mb-6">Favorites</h2>

                {favoriteItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-500">
                    <p className="text-lg font-medium mb-2">No favorites yet</p>
                    <p>Add products from the home page to see them here.</p>
                  </div>
                ) : (
                  favoriteItems.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between p-4 border rounded-lg mb-3 gap-3"
                    >
                      <div>
                        <p className="font-medium text-gray-900">{p.name}</p>
                        <p className="text-sm text-gray-500">{p.category}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold text-green-600">
                          ${p.price.toFixed(2)}
                        </span>
                        <button
                          onClick={() => removeFavorite(p.id)}
                          className="text-red-600 hover:text-red-800 text-sm"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ADDRESSES */}
            {activeTab === "addresses" && (
              <div>
                <h2 className="text-2xl font-bold mb-6">Saved Addresses</h2>

                {addressList.map((address) => (
                  <div
                    key={address.id}
                    className="border rounded-xl p-5 mb-4 bg-green-50"
                  >
                    <div className="flex justify-between items-start gap-4 mb-3">
                      <div>
                        <p className="font-semibold text-gray-900">
                          {address.title}
                        </p>
                        <p className="text-sm text-gray-500">{address.name}</p>
                      </div>
                      <span className="text-sm text-green-700 font-semibold">
                        Primary
                      </span>
                    </div>
                    <p className="text-gray-700">{address.address}</p>
                    <p className="text-gray-700">{address.city}</p>
                    <p className="text-gray-500 text-sm mt-2">
                      {address.phone}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* PAYMENT */}
            {activeTab === "payment" && (
              <div>
                <h2 className="text-2xl font-bold mb-6">Payment Methods</h2>

                {paymentList.map((payment) => (
                  <div
                    key={payment.id}
                    className="border rounded-xl p-5 mb-4 bg-blue-50"
                  >
                    <div className="flex justify-between items-center gap-4 mb-3">
                      <div>
                        <p className="font-semibold text-gray-900">
                          {payment.label}
                        </p>
                        <p className="text-sm text-gray-500">
                          {payment.cardholder}
                        </p>
                      </div>
                      <span className="text-sm text-blue-700 font-semibold">
                        {payment.expires}
                      </span>
                    </div>
                    <p className="text-gray-700">{payment.details}</p>
                  </div>
                ))}
              </div>
            )}

            {/* SETTINGS */}
            {activeTab === "settings" && (
              <div>
                <h2 className="text-2xl font-bold mb-6">Account Settings</h2>

                {settingsList.map((setting) => (
                  <div
                    key={setting.id}
                    className="border rounded-xl p-5 mb-4 bg-white"
                  >
                    <div className="flex justify-between items-start gap-4">
                      <div>
                        <p className="font-semibold text-gray-900">
                          {setting.label}
                        </p>
                        <p className="text-sm text-gray-500">
                          {setting.description}
                        </p>
                      </div>
                      <span className="text-sm text-gray-700 font-semibold">
                        {setting.value}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
const STATUS_STYLES = {
  Processing: "bg-blue-50 text-blue-700",
  PENDING_PAYMENT: "bg-yellow-50 text-yellow-700",
  CONFIRMED: "bg-green-50 text-green-700",
  PROCESSING: "bg-blue-50 text-blue-700",
  SHIPPED: "bg-indigo-50 text-indigo-700",
  DELIVERED: "bg-green-100 text-green-800",
  Cancelled: "bg-red-50 text-red-700",
  CANCELLED: "bg-red-50 text-red-700",
  EXPIRED: "bg-gray-100 text-gray-500",
};

const CANCELLABLE = [
  "Processing",
  "PENDING_PAYMENT",
  "Pending",
  "Pending Payment",
];

function OrderCard({ order, onCancel }) {
  const [expanded, setExpanded] = useState(false);
  const statusStyle =
    STATUS_STYLES[order.status] ?? "bg-gray-100 text-gray-600";
  const canCancel = CANCELLABLE.includes(order.status);

  const displayId =
    order.source === "api"
      ? order.id.slice(0, 8).toUpperCase()
      : order.id.slice(-8).toUpperCase();

  return (
    <div className="border rounded-xl mb-4 overflow-hidden">
      {/* Header row */}
      <div className="p-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-gray-900">Order #{displayId}</p>
              {order.source === "api" && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">
                  Confirmed
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 mt-0.5">{order.date}</p>
          </div>

          <div className="text-right shrink-0">
            <p className="font-semibold text-gray-900">
              ${Number(order.total ?? 0).toFixed(2)}
            </p>
            <p className="text-sm text-gray-500">
              {order.itemCount} item{order.itemCount !== 1 ? "s" : ""}
            </p>
          </div>
        </div>

        {/* Totals breakdown */}
        {order.subtotal != null && (
          <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
            <span>
              Subtotal:{" "}
              <span className="text-gray-700">
                ${Number(order.subtotal).toFixed(2)}
              </span>
            </span>
            <span>
              Shipping:{" "}
              <span className="text-gray-700">
                {Number(order.shipping) === 0
                  ? "Free"
                  : `$${Number(order.shipping).toFixed(2)}`}
              </span>
            </span>
            <span>
              Tax:{" "}
              <span className="text-gray-700">
                ${Number(order.tax).toFixed(2)}
              </span>
            </span>
          </div>
        )}

        {/* Status row */}
        <div className="flex items-center justify-between gap-3 mt-3">
          <span
            className={`text-xs font-semibold px-2.5 py-1 rounded-full ${statusStyle}`}
          >
            {order.status}
          </span>

          <div className="flex items-center gap-2">
            {canCancel && (
              <button
                onClick={() => onCancel(order.id)}
                className="text-sm text-red-600 border border-red-200 rounded-lg px-3 py-1.5 hover:bg-red-50 transition-colors"
              >
                Cancel
              </button>
            )}

            {Array.isArray(order.items) && order.items.length > 0 && (
              <button
                onClick={() => setExpanded((v) => !v)}
                className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
              >
                {expanded ? "Hide items ▲" : "Show items ▼"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Expandable item list */}
      {expanded && Array.isArray(order.items) && order.items.length > 0 && (
        <div className="border-t px-4 py-3 space-y-3 bg-gray-50">
          {order.items.map((item, idx) => (
            <div key={item.id ?? idx} className="flex items-center gap-3">
              {item.image ? (
                <img
                  src={item.image}
                  alt={item.name}
                  className="w-10 h-10 rounded object-cover shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded bg-gray-200 shrink-0" />
              )}
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm text-gray-900 truncate">
                  {item.name}
                </p>
                <p className="text-xs text-gray-500">
                  {item.unit && `${item.unit} · `}Qty {item.quantity}
                </p>
              </div>
              <p className="text-sm font-medium text-gray-900 shrink-0">
                ${(Number(item.price) * item.quantity).toFixed(2)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default Account;
