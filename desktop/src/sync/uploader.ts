import type { LocalDb, LocalEventRow } from "../storage/db.js";

export interface UploaderDeps {
  db: LocalDb;
  apiBase: string;
  getToken: () => Promise<string | null>;
  agentInstanceId: string;
  agentVersion: string;
  batchSize: number;
  maxAttempts: number;
  fetch: typeof globalThis.fetch;
}

export interface Uploader {
  upload(): Promise<void>;
}

function rowToPayload(row: LocalEventRow) {
  return {
    idempotencyKey: row.idempotencyKey,
    occurredAt: row.occurredAt,
    matterId: row.matterId,
    durationSeconds: row.durationSeconds,
    processName: row.processName,
    windowTitle: row.windowTitle,
    windowTitleHash: row.windowTitleHash,
    hadInput: row.hadInput === 1,
    hadInputInActiveWindow: row.hadInputInActiveWindow === 1,
    isIdle: row.isIdle === 1,
    isPausedByUser: row.isPausedByUser === 1,
    powerState: row.powerState,
    activityPolicyVersion: row.activityPolicyVersion,
  };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function createUploader(deps: UploaderDeps): Uploader {
  const { db, apiBase, getToken, agentInstanceId, agentVersion, batchSize, maxAttempts, fetch } = deps;

  async function tryUpload(rows: LocalEventRow[], token: string): Promise<boolean> {
    try {
      const res = await fetch(`${apiBase}/events/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ agentInstanceId, agentVersion, events: rows.map(rowToPayload) }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function upload(): Promise<void> {
    const rows = db.getUnsyncedEvents(batchSize);
    if (rows.length === 0) return;

    const token = await getToken();
    if (!token) return;

    let ok = false;
    let delayMs = 1000;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      ok = await tryUpload(rows, token);
      if (ok) break;
      if (attempt < maxAttempts) {
        await sleep(delayMs);
        delayMs = Math.min(delayMs * 2, 30_000); // cap at 30s
      }
    }

    if (ok) {
      db.markSynced(rows.map((r) => r.idempotencyKey));
    } else {
      db.incrementAttempts(rows.map((r) => r.idempotencyKey));
    }
  }

  return { upload };
}
