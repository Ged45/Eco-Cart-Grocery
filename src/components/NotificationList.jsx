import { Bell, CheckCheck, RefreshCw } from "lucide-react";

/**
 * Reusable notification list used by the customer account page and the admin
 * notification history page.
 */
export default function NotificationList({
  notifications = [],
  loading = false,
  error = "",
  onMarkRead,
  onMarkAllRead,
  onRefresh,
  showUser = false,
  emptyText = "No notifications yet.",
  renderActions,
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-gray-500">
        <RefreshCw className="w-4 h-4 animate-spin" />
        Loading notifications…
      </div>
    );
  }

  return (
    <div>
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-500">
          {notifications.length} notification
          {notifications.length === 1 ? "" : "s"}
        </p>
        <div className="flex gap-2">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh
            </button>
          )}
          {onMarkAllRead && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="flex items-center gap-1.5 rounded-lg border border-green-200 px-3 py-1.5 text-sm text-green-700 hover:bg-green-50"
            >
              <CheckCheck className="w-4 h-4" />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-500">
          <Bell className="mx-auto mb-2 h-6 w-6 text-gray-400" />
          {emptyText}
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-4 ${
                item.readAt
                  ? "border-gray-200 bg-white"
                  : "border-green-200 bg-green-50"
              }`}
            >
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                <div>
                  {showUser && item.user && (
                    <p className="mb-1 text-xs font-semibold text-gray-500">
                      {item.user.fullName} · {item.user.email}
                    </p>
                  )}
                  <p className="text-sm text-gray-900">{item.message}</p>
                  <p className="mt-1 text-xs text-gray-400">
                    {new Date(item.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {!item.readAt && onMarkRead && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(item.id)}
                      className="rounded-lg border border-green-300 px-3 py-1 text-xs font-medium text-green-700 hover:bg-green-100"
                    >
                      Mark read
                    </button>
                  )}
                  {renderActions && renderActions(item)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
