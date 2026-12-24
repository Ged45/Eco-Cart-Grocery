import { createContext, useContext, useEffect, useState } from "react";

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
  const isLoggedIn = Boolean(session?.user);
  const user = session?.user ?? null;

  useEffect(() => {
    if (session?.user) {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ user: session.user }));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }, [session]);

  const login = (userData) => {
    const email = String(userData?.email ?? "")
      .trim()
      .toLowerCase();
    setSession({
      user: {
        ...userData,
        email,
        accountId: hashAccountId(email),
      },
    });
  };

  const logout = () => {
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
        user,
        login,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
