import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { authApi } from "../api/client";

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

const SESSION_KEY = "ecocart.session";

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

function normalizeUser(apiUser, fallback = {}) {
  const email = String(apiUser?.email ?? fallback.email ?? "")
    .trim()
    .toLowerCase();
  const fullName = apiUser?.fullName ?? fallback.fullName ?? "";
  const nameParts = fullName.trim().split(/\s+/).filter(Boolean);
  return {
    ...fallback,
    ...apiUser,
    id: apiUser?.id ?? fallback.id ?? null,
    userId: apiUser?.id ?? fallback.userId,
    email,
    fullName,
    firstName: fallback.firstName ?? nameParts[0] ?? "",
    lastName: fallback.lastName ?? nameParts.slice(1).join(" "),
    phone: apiUser?.phone ?? fallback.phone ?? "",
    role: apiUser?.role ?? fallback.role ?? "CUSTOMER",
    accountId: hashAccountId(email),
  };
}

export const AuthProvider = ({ children }) => {
  const readSession = () => {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY));
    } catch {
      return null;
    }
  };

  const [session, setSession] = useState(readSession);
  const accessToken = session?.accessToken ?? null;
  const accessTokenRef = useRef(accessToken);

  const isLoggedIn = Boolean(session?.user);
  const user = session?.user ?? null;
  const isAdmin = user?.role === "ADMIN";
  const sessionReady = true;

  const persistSession = useCallback((next) => {
    if (next?.user) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
    setSession(next);
    const nextToken = next?.accessToken ?? null;
    if (accessTokenRef.current !== nextToken && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("eco-cart:session-change", { detail: nextToken })
      );
    }
    accessTokenRef.current = nextToken;
  }, []);

  useEffect(() => {
    if (session?.user) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }, [session]);

  useEffect(() => {
    const onTokensRefreshed = (event) => {
      const nextToken = event.detail;
      setSession((prev) => {
        if (!prev?.user) return prev;
        const next = { ...prev, accessToken: nextToken };
        localStorage.setItem(SESSION_KEY, JSON.stringify(next));
        return next;
      });
      if (accessTokenRef.current !== nextToken) {
        accessTokenRef.current = nextToken;
        window.dispatchEvent(
          new CustomEvent("eco-cart:session-change", { detail: nextToken })
        );
      }
    };
    window.addEventListener("eco-cart:tokens-refreshed", onTokensRefreshed);
    return () =>
      window.removeEventListener("eco-cart:tokens-refreshed", onTokensRefreshed);
  }, []);

  // Legacy setter for local demo sessions without a backend token.
  const login = useCallback(
    (userData, token, refreshToken) => {
      persistSession({
        user: normalizeUser(userData),
        accessToken: typeof token === "string" && token ? token : null,
        refreshToken: typeof refreshToken === "string" ? refreshToken : null,
      });
    },
    [persistSession]
  );

  const applyApiSession = useCallback(
    (payload) => {
      const nextSession = {
        user: normalizeUser(payload.user),
        accessToken: payload.accessToken,
        refreshToken: payload.refreshToken ?? null,
      };
      persistSession(nextSession);
      return nextSession;
    },
    [persistSession]
  );

  const signIn = useCallback(
    async (email, password) => {
      const payload = await authApi.login({ email, password });
      return applyApiSession(payload);
    },
    [applyApiSession]
  );

  const register = useCallback(async (formData) => {
    // Registration now sends a Brevo verification email. No session is
    // created until the user opens the verification link.
    return authApi.register(formData);
  }, []);

  const verifyEmail = useCallback(
    async (token) => {
      const payload = await authApi.verifyEmail(token);
      return applyApiSession(payload);
    },
    [applyApiSession]
  );

  const resendVerification = useCallback(
    (email) => authApi.resendVerification(email),
    []
  );

  const logout = useCallback(() => {
    authApi.logout().catch(() => undefined);
    persistSession(null);
  }, [persistSession]);

  const updateUser = useCallback((userData) => {
    setSession((prev) => {
      if (!prev?.user) return prev;
      const next = { ...prev, user: { ...prev.user, ...userData } };
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const saveProfile = useCallback(
    async (updates) => {
      if (!accessToken) {
        updateUser(updates);
        return updates;
      }
      const updated = await authApi.updateMe(accessToken, updates);
      const normalized = normalizeUser(updated, user ?? {});
      updateUser(normalized);
      return normalized;
    },
    [accessToken, updateUser, user]
  );

  const value = useMemo(
    () => ({
      isLoggedIn,
      sessionReady,
      user,
      isAdmin,
      accessToken,
      login,
      signIn,
      register,
      verifyEmail,
      resendVerification,
      logout,
      updateUser,
      saveProfile,
    }),
    [
      isLoggedIn,
      sessionReady,
      user,
      isAdmin,
      accessToken,
      login,
      signIn,
      register,
      verifyEmail,
      resendVerification,
      logout,
      updateUser,
      saveProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
