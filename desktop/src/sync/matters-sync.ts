import type { LocalDb } from "../storage/db.js";

interface MatterFromApi {
  id: string;
  name: string;
  matchPatterns: string[];
  client: { id: string; name: string };
  archivedAt: string | null;
}

export interface MattersSyncDeps {
  db: LocalDb;
  apiBase: string;
  getToken: () => Promise<string | null>;
  fetch: typeof globalThis.fetch;
  onMatterArchived?: (id: string) => void;
}

export async function syncMatters(deps: MattersSyncDeps): Promise<void> {
  const { db, apiBase, getToken, fetch } = deps;
  const token = await getToken();
  if (!token) return;
  const headers = { Authorization: `Bearer ${token}` };

  // Fetch all clients and their active matters
  const clientsRes = await fetch(`${apiBase}/clients`, { headers });
  if (!clientsRes.ok) return;
  const clients = await clientsRes.json() as { id: string; name: string }[];

  for (const client of clients) {
    const mattersRes = await fetch(`${apiBase}/clients/${client.id}/matters`, { headers });
    if (!mattersRes.ok) continue;
    const matters = await mattersRes.json() as MatterFromApi[];

    for (const m of matters) {
      db.upsertMatter({
        id: m.id,
        name: m.name,
        clientId: client.id,
        clientName: client.name,
        archived: m.archivedAt !== null,
        matchPatterns: m.matchPatterns ?? [],
      });
    }
  }

  // Fetch recently archived — since 24h ago
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const archivedRes = await fetch(`${apiBase}/matters/recently-archived?since=${since}`, { headers });
  if (!archivedRes.ok) return;
  const archived = await archivedRes.json() as { id: string }[];
  for (const m of archived) {
    db.markMatterArchived(m.id);
    deps.onMatterArchived?.(m.id);
  }
}
