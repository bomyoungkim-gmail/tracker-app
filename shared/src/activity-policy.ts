import type { RawEvent, SessionForAnalysis, InconsistencyFlag } from "./models.js";

export const DEFAULT_ACTIVITY_POLICY: ActivityPolicy = {
  idleThresholdSeconds: 300,
  requireInputInActiveWindow: false,
  inputDensityEnabled: false,
  inputDensityMinEventsPerMin: 3,
};

export interface ActivityPolicy {
  idleThresholdSeconds: number;
  requireInputInActiveWindow: boolean;
  inputDensityEnabled: boolean;
  inputDensityMinEventsPerMin: number;
}

export function isActiveEvent(event: RawEvent, policy: ActivityPolicy): boolean {
  if (event.isPausedByUser) return false;
  if (event.isIdle) return false;
  if (!event.hadInput) return false;
  if (policy.requireInputInActiveWindow && !event.hadInputInActiveWindow) return false;
  return true;
}

const LONG_SESSION_THRESHOLD_SECONDS = 6 * 3600;
const EXCESSIVE_DAILY_HOURS_SECONDS = 12 * 3600;
const PERIODIC_INTERVAL_TOLERANCE_MS = 500;

export function detectInconsistencies(
  session: SessionForAnalysis,
  policy: ActivityPolicy
): InconsistencyFlag[] {
  const flags: InconsistencyFlag[] = [];

  const durationSeconds = (session.endedAt.getTime() - session.startedAt.getTime()) / 1000;
  if (durationSeconds > LONG_SESSION_THRESHOLD_SECONDS && session.idleSeconds === 0) {
    flags.push("LONG_SESSION_NO_IDLE");
  }

  if (session.activeSeconds > EXCESSIVE_DAILY_HOURS_SECONDS) {
    flags.push("EXCESSIVE_DAILY_HOURS");
  }

  if (policy.inputDensityEnabled && hasPeriodicInputPattern(session.events)) {
    flags.push("SUSPICIOUS_INPUT_PATTERN");
  }

  return flags;
}

function hasPeriodicInputPattern(
  events: SessionForAnalysis["events"]
): boolean {
  const inputEvents = events.filter((e) => e.hadInput);
  if (inputEvents.length < 4) return false;

  const intervals: number[] = [];
  for (let i = 1; i < inputEvents.length; i++) {
    const prev = inputEvents[i - 1];
    const curr = inputEvents[i];
    if (prev && curr) {
      intervals.push(curr.occurredAt.getTime() - prev.occurredAt.getTime());
    }
  }

  if (intervals.length < 3) return false;

  const first = intervals[0];
  if (first === undefined) return false;

  return intervals.every((interval) => Math.abs(interval - first) <= PERIODIC_INTERVAL_TOLERANCE_MS);
}
