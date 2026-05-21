import { createHash } from "node:crypto";
import type { LocalDb } from "../storage/db.js";

interface ActivityPolicy {
  idleThresholdSeconds: number;
  requireInputInActiveWindow: boolean;
  inputDensityEnabled: boolean;
}

export interface PolicySyncDeps {
  db: LocalDb;
  apiBase: string;
  getToken: () => Promise<string | null>;
  fetch: typeof globalThis.fetch;
}

function policyVersion(p: ActivityPolicy): string {
  return createHash("sha256")
    .update(`${p.idleThresholdSeconds}|${p.requireInputInActiveWindow}|${p.inputDensityEnabled}`)
    .digest("hex")
    .slice(0, 8);
}

export async function syncActivityPolicy(deps: PolicySyncDeps): Promise<void> {
  const { db, apiBase, getToken, fetch } = deps;
  const token = await getToken();
  if (!token) return;

  try {
    const res = await fetch(`${apiBase}/org/activity-policy`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const policy = (await res.json()) as ActivityPolicy;

    db.raw.prepare(`
      UPDATE agent_policy SET
        idleThresholdSeconds = ?,
        requireInputInActiveWindow = ?,
        inputDensityEnabled = ?,
        activityPolicyVersion = ?
      WHERE id = 1
    `).run(
      policy.idleThresholdSeconds,
      policy.requireInputInActiveWindow ? 1 : 0,
      policy.inputDensityEnabled ? 1 : 0,
      policyVersion(policy),
    );
  } catch {
    // network error — keep existing policy
  }
}
