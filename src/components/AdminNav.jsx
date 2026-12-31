import { NavLink } from "react-router-dom";
import { motion } from "framer-motion";
import {
  BarChart3,
  Bell,
  ClipboardList,
  CreditCard,
  ShoppingBasket,
  Tags,
  Users,
} from "lucide-react";

const LINKS = [
  { to: "/admin", label: "Orders", end: true, icon: ClipboardList },
  { to: "/admin/reports", label: "Sales Reports", icon: BarChart3 },
  { to: "/admin/products", label: "Products", icon: ShoppingBasket },
  { to: "/admin/categories", label: "Categories", icon: Tags },
  { to: "/admin/payments", label: "Payments", icon: CreditCard },
  { to: "/admin/notifications", label: "Notifications", icon: Bell },
  { to: "/admin/users", label: "Users", icon: Users },
];

export default function AdminNav() {
  return (
    <div className="border-b bg-white">
      <nav
        className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8"
        aria-label="Admin sections"
      >
        {LINKS.map((link) => {
          const Icon = link.icon;
          return (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `relative flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "text-white"
                    : "text-gray-600 hover:bg-green-50 hover:text-green-700"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="admin-nav-active"
                      className="absolute inset-0 rounded-lg bg-green-600"
                      transition={{ type: "spring", stiffness: 500, damping: 35 }}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Icon className="h-4 w-4" />
                    {link.label}
                  </span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
