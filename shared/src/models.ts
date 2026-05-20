export type PowerState = "awake" | "locked" | "sleep";

export interface RawEvent {
  idempotencyKey: string;
  occurredAt: Date;
  userId: string;
  matterId: string | null;
  agentInstanceId: string;
  durationSeconds: number;
  processName: string;
  hadInput: boolean;
  isIdle: boolean;
  isPausedByUser: boolean;
  powerState: PowerState;
  agentVersion: string;
  // optional: absent in older agent versions
  windowTitleHash?: string | null;
  hadInputInActiveWindow?: boolean;
  activityPolicyVersion?: string;
}

export type InconsistencyFlag =
  | "LONG_SESSION_NO_IDLE"
  | "EXCESSIVE_DAILY_HOURS"
  | "SUSPICIOUS_INPUT_PATTERN";

export interface SessionForAnalysis {
  startedAt: Date;
  endedAt: Date;
  activeSeconds: number;
  idleSeconds: number;
  events: Pick<RawEvent, "occurredAt" | "hadInput" | "durationSeconds">[];
}
