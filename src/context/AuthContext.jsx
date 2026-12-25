import { createContext, useContext, useEffect, useRef, useState } from "react";

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

const SESSION_KEY = "ecocart.session";

// Stable per-email account id for the simulated login until the API-backed
// auth module replaces it. Different emails must never share private state.
export const hashAccountId = (email) => {
  const normalized = String(email ?? "")
    .trim()
    .toLowerCase();
  let hash = 5381;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(i)) & 0xffffffff;
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

// Simulated admin emails — replaced by the JWT role claim when KAN-1 lands.
const ADMIN_EMAILS = ["admin@ecocart.dev", "admin@example.com"];

// Derives a stable fake UUID from an email string so the x-admin-id header
// always carries the same value for a given admin account across reloads.
export const fakeAdminUuid = (email) => {
  const h = hashAccountId(email);
  return `${h.slice(0, 8)}-${h.slice(0, 4)}-4${h.slice(1, 4)}-a${h.slice(1, 4)}-${h}${h.slice(0, 4)}`;
};

// Derives a stable v4-shaped UUID from an email for use as x-user-id until
// the real auth module provides a database-backed UUID.
export const fakeUserUuid = (email) => {
  const h1 = hashAccountId(email);
  const h2 = hashAccountId(email + "_salt");
  return `${h1}-${h2.slice(0, 4)}-4${h2.slice(1, 4)}-a${h2.slice(1, 4)}-${h1}${h2.slice(0, 4)}`;
};

export const accountStateKey = (accountId) => `ecocart.account.${accountId}`;

export const AuthProvider = ({ children }) => {
  const readSession = () => {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY));
    } catch {
      return null;
    }
  };

  const [session, setSession] = useState(readSession);
  const [accessToken, setAccessToken] = useState(null);
  const accessTokenRef = useRef(null);

  const isLoggedIn = Boolean(session?.user);
  const user = session?.user ?? null;
  const isAdmin = user?.role === "ADMIN";
  // Session is read synchronously from localStorage, so it is always ready
  // on the first render. This flag lets route guards avoid a flash-redirect.
  const sessionReady = true;

  useEffect(() => {
    if (session?.user) {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ user: session.user }));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }, [session]);

  const applyAccessToken = (token) => {
    const nextToken = typeof token === "string" && token ? token : null;
    if (accessTokenRef.current !== nextToken && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("eco-cart:session-change", { detail: nextToken })
      );
    }
    accessTokenRef.current = nextToken;
    setAccessToken(nextToken);
  };

  const login = (userData, token) => {
    const email = String(userData?.email ?? "")
      .trim()
      .toLowerCase();
    const role = ADMIN_EMAILS.includes(email) ? "ADMIN" : "CUSTOMER";
    const adminId = role === "ADMIN" ? fakeAdminUuid(email) : undefined;
    // userId is a stable UUID derived from the email, used as x-user-id until
    // the real auth module provides a database-backed UUID.
    const userId = role === "CUSTOMER" ? fakeUserUuid(email) : undefined;
    applyAccessToken(token);
    setSession({
      user: {
        ...userData,
        email,
        role,
        adminId,
        userId,
        accountId: hashAccountId(email),
      },
    });
  };

  const logout = () => {
    applyAccessToken(null);
    setSession(null);
  };

  const updateUser = (userData) => {
    setSession((prev) =>
      prev?.user ? { user: { ...prev.user, ...userData } } : prev,
    );
  };

  return (
    <AuthContext.Provider
      value={{
        isLoggedIn,
        sessionReady,
        user,
        isAdmin,
        accessToken,
        login,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
