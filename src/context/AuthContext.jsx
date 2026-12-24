import { createContext, useContext, useState } from "react";

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(null);

  const login = (userData, token) => {
    const nextToken = typeof token === "string" && token ? token : null;
    if (accessToken !== nextToken && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("eco-cart:session-change", { detail: nextToken })
      );
    }
    setIsLoggedIn(true);
    setUser(userData);
    setAccessToken(nextToken);
  };

  const logout = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("eco-cart:session-change", { detail: null })
      );
    }
    setIsLoggedIn(false);
    setUser(null);
    setAccessToken(null);
  };

  const updateUser = (userData) => {
    setUser(prev => ({ ...prev, ...userData }));
  };

  return (
    <AuthContext.Provider value={{
      isLoggedIn,
      user,
      accessToken,
      login,
      logout,
      updateUser
    }}>
      {children}
    </AuthContext.Provider>
  );
};