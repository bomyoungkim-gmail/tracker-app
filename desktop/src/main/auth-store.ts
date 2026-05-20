import keytar from "keytar";

const SERVICE = "lawrence-tracker";

function tokenExpiresInSeconds(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64").toString());
    return (payload.exp as number) - Math.floor(Date.now() / 1000);
  } catch {
    return 0;
  }
}

export async function getStoredToken(): Promise<string> {
  const token = await keytar.getPassword(SERVICE, "accessToken");
  if (!token) throw new Error("Not authenticated");
  return token;
}

export async function storeTokens(accessToken: string, refreshToken: string): Promise<void> {
  await keytar.setPassword(SERVICE, "accessToken", accessToken);
  await keytar.setPassword(SERVICE, "refreshToken", refreshToken);
}

/** Returns a valid access token, refreshing it if it expires within 60s. */
export async function getValidToken(apiBase: string): Promise<string> {
  const access = await keytar.getPassword(SERVICE, "accessToken");
  if (!access) throw new Error("Not authenticated");

  if (tokenExpiresInSeconds(access) > 60) return access;

  const refresh = await keytar.getPassword(SERVICE, "refreshToken");
  if (!refresh) throw new Error("No refresh token");

  const res = await fetch(`${apiBase}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: refresh }),
  });

  if (!res.ok) throw new Error("Token refresh failed");

  const data = await res.json() as { accessToken: string; refreshToken: string };
  await storeTokens(data.accessToken, data.refreshToken);
  return data.accessToken;
}

export async function clearTokens(): Promise<void> {
  await keytar.deletePassword(SERVICE, "accessToken");
  await keytar.deletePassword(SERVICE, "refreshToken");
}

export async function getStoredAgentInstanceId(
  apiBase: string,
  getToken: () => Promise<string>
): Promise<string> {
  const stored = await keytar.getPassword(SERVICE, "agentInstanceId");
  if (stored) return stored;

  // First run — register this agent instance with the backend
  const os = await import("node:os");
  const token = await getToken();
  const res = await fetch(`${apiBase}/agent/instances`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      platform: process.platform,
      osVersion: os.release(),
      agentVersion: (await import("electron")).app.getVersion(),
      hostname: os.hostname(),
    }),
  });

  if (!res.ok) throw new Error("Failed to register agent instance");
  const { id } = await res.json() as { id: string };
  await keytar.setPassword(SERVICE, "agentInstanceId", id);
  return id;
}
