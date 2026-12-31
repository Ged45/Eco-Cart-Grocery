import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import AdminNav from "./AdminNav";

export default function AdminShell({ title, children }) {
  const navigate = useNavigate();
  const { user, isAdmin, sessionReady, accessToken, logout } = useAuth();

  useEffect(() => {
    if (sessionReady && (!isAdmin || !accessToken)) {
      navigate("/login", { replace: true });
    }
  }, [sessionReady, isAdmin, accessToken, navigate]);

  if (!isAdmin || !accessToken) return null;

  const initial = (user?.fullName || user?.email || "A")
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 border-b bg-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-green-600">
              <ShieldCheck className="h-4 w-4 text-white" />
            </div>
            <span className="text-sm font-bold text-gray-900">
              Admin · {title}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-green-50 text-xs font-semibold text-green-700">
              {initial}
            </span>
            <span className="hidden text-xs text-gray-400 sm:block">
              {user?.email}
            </span>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate("/login");
              }}
              className="flex items-center gap-1.5 text-sm text-red-600 hover:text-red-700"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:block">Logout</span>
            </button>
          </div>
        </div>
        <AdminNav />
      </div>
      <motion.div
        key={title}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8"
      >
        {children}
      </motion.div>
    </div>
  );
}
