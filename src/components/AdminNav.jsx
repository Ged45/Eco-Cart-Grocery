import { NavLink } from "react-router-dom";

const LINKS = [
  { to: "/admin", label: "Orders", end: true },
  { to: "/admin/reports", label: "Sales Reports" },
  { to: "/admin/products", label: "Products" },
  { to: "/admin/categories", label: "Categories" },
  { to: "/admin/payments", label: "Payments" },
  { to: "/admin/notifications", label: "Notifications" },
  { to: "/admin/users", label: "Users" },
];

export default function AdminNav() {
  return (
    <div className="border-b bg-white">
      <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8">
        {LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) =>
              `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-green-600 text-white"
                  : "text-gray-600 hover:bg-green-50 hover:text-green-700"
              }`
            }
          >
            {link.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
