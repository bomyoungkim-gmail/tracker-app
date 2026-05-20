import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { createApiClient, type TrackerApi } from "../lib/api.js";
import {
  type AuthState,
  clearAuthState,
  getAccessToken,
  getRefreshToken,
  loadAuthState,
  saveAuthState,
} from "../lib/auth.js";

const API_BASE = import.meta.env["VITE_API_BASE"] ?? "http://localhost:3000";

interface AuthCtx {
  auth: AuthState | null;
  api: TrackerApi;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<AuthState | null>(() => loadAuthState());

  const api = useMemo(
    () =>
      createApiClient({
        baseUrl: API_BASE,
        getToken: getAccessToken,
        fetch: globalThis.fetch.bind(globalThis),
        getRefreshToken,
        onTokenRefreshed: (res) => setAuth(saveAuthState(res)),
      }),
    []
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
      setAuth(saveAuthState(res));
    },
    [api]
  );

  const logout = useCallback(() => {
    // Fire-and-forget: invalidate refresh tokens on server
    const token = getAccessToken();
    if (token) {
      globalThis.fetch(`${API_BASE}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    // Clear keytar tokens in Electron context if available
    (window as unknown as { tracker?: { logout(): Promise<void> } }).tracker?.logout().catch(() => {});
    clearAuthState();
    setAuth(null);
  }, []);

  return <Ctx.Provider value={{ auth, api, login, logout }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
