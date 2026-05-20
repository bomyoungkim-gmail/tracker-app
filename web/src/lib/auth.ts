import type { ApiUser, AuthResponse, TrackerApi } from "./api.js";

const ACCESS_KEY = "ltt_access";
const REFRESH_KEY = "ltt_refresh";

export interface AuthState {
  user: ApiUser;
  accessToken: string;
  refreshToken: string;
}

export function loadAuthState(): AuthState | null {
  const access = localStorage.getItem(ACCESS_KEY);
  const refresh = localStorage.getItem(REFRESH_KEY);
  if (!access || !refresh) return null;
  try {
    const payload = JSON.parse(atob(access.split(".")[1]!));
    // JWT uses "userId" (not "sub"); email/name not encoded — leave empty until refresh
    const user: ApiUser = {
      id: payload.userId ?? payload.sub ?? "",
      email: payload.email ?? "",
      name: payload.name ?? "",
      role: payload.role,
      organizationId: payload.organizationId,
    };
    if (!user.id || !user.role) return null;
    return { user, accessToken: access, refreshToken: refresh };
  } catch {
    return null;
  }
}

export function saveAuthState(res: AuthResponse): AuthState {
  localStorage.setItem(ACCESS_KEY, res.accessToken);
  localStorage.setItem(REFRESH_KEY, res.refreshToken);
  // If running inside the Electron desktop agent, sync tokens to keytar
  const tracker = (window as unknown as { tracker?: { storeTokens?: (a: string, r: string) => Promise<void> } }).tracker;
  tracker?.storeTokens?.(res.accessToken, res.refreshToken)?.catch(() => {});
  return { user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken };
}

export function clearAuthState(): void {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY);
}

export async function refreshAuth(api: TrackerApi): Promise<AuthState | null> {
  const refresh = localStorage.getItem(REFRESH_KEY);
  if (!refresh) return null;
  try {
    const res = await api.refresh(refresh);
    return saveAuthState(res);
  } catch {
    clearAuthState();
    return null;
  }
}
