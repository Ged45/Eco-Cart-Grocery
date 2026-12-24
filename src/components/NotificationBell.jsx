import { useState, useEffect, useRef } from 'react';
import { Bell } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { getNotifications, markNotificationRead } from '../api/reports.js';

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const ref = useRef(null);

  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('eco_cart_token') : null;

  const fetchNotifications = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const data = await getNotifications();
      setNotifications(data.notifications ?? []);
      setUnread((data.notifications ?? []).filter(n => !n.readAt).length);
    } catch {
      // silently fail — user may not be logged in
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Defer the first fetch so setState runs in a timer callback, not
    // synchronously inside the effect body.
    const initial = setTimeout(fetchNotifications, 0);
    const interval = setInterval(fetchNotifications, 30000);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMarkRead = async (id) => {
    await markNotificationRead(id);
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, readAt: new Date().toISOString() } : n));
    setUnread(prev => Math.max(0, prev - 1));
  };

  if (!token) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        className="relative p-2 hover:bg-gray-100 rounded-full transition-colors"
        aria-label="Notifications"
      >
        <Bell className="w-5 h-5 text-gray-700" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            className="absolute right-0 top-full mt-2 w-80 bg-white rounded-xl shadow-lg border border-gray-100 z-50 overflow-hidden"
          >
            <div className="px-4 py-3 border-b bg-gray-50 flex items-center justify-between">
              <span className="font-semibold text-gray-800 text-sm">Notifications</span>
              {unread > 0 && <span className="text-xs text-gray-500">{unread} unread</span>}
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-gray-50">
              {loading ? (
                <div className="p-4 text-center text-sm text-gray-400">Loading…</div>
              ) : notifications.length === 0 ? (
                <div className="p-6 text-center text-sm text-gray-400">No notifications yet</div>
              ) : (
                notifications.map(n => (
                  <div
                    key={n.id}
                    className={`px-4 py-3 cursor-pointer hover:bg-gray-50 ${!n.readAt ? 'bg-green-50/60' : ''}`}
                    onClick={() => !n.readAt && handleMarkRead(n.id)}
                  >
                    <p className="text-sm text-gray-800">{n.message}</p>
                    <p className="text-xs text-gray-400 mt-1">
                      {new Date(n.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                    {!n.readAt && <span className="inline-block w-2 h-2 bg-green-500 rounded-full mt-1" />}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
