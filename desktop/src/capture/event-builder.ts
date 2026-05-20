import { createHash, randomUUID } from "node:crypto";
import type { RawEvent } from "@tracker/shared";

export interface CaptureSnapshot {
  agentInstanceId: string;
  matterId: string | null;
  processName: string;
  windowTitle: string | null;
  hadInput: boolean;
  hadInputInActiveWindow: boolean;
  idleSeconds: number;
  isPausedByUser: boolean;
  powerState: "awake" | "locked" | "sleep";
  agentVersion: string;
  activityPolicyVersion: string;
  idleThresholdSeconds: number;
}

const POLL_INTERVAL_SECONDS = 30;

export function normalizeWindowTitle(title: string | null): string | null {
  if (title === null) return null;
  return title.trim().toLowerCase();
}

export function hashWindowTitle(normalized: string): string {
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

export function buildEvent(snapshot: CaptureSnapshot): RawEvent & { windowTitleHash: string | null } {
  const normalized = normalizeWindowTitle(snapshot.windowTitle);
  const windowTitleHash = normalized !== null ? hashWindowTitle(normalized) : null;

  return {
    idempotencyKey: randomUUID(),
    occurredAt: new Date(),
    userId: "",                        // filled in by uploader from stored credentials
    agentInstanceId: snapshot.agentInstanceId,
    matterId: snapshot.matterId,
    durationSeconds: POLL_INTERVAL_SECONDS,
    processName: snapshot.processName,
    hadInput: snapshot.hadInput,
    hadInputInActiveWindow: snapshot.hadInputInActiveWindow,
    isIdle: snapshot.idleSeconds >= snapshot.idleThresholdSeconds,
    isPausedByUser: snapshot.isPausedByUser,
    powerState: snapshot.powerState,
    agentVersion: snapshot.agentVersion,
    activityPolicyVersion: snapshot.activityPolicyVersion,
    windowTitleHash,
  };
}
