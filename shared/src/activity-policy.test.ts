import { describe, it, expect } from "vitest";
import { isActiveEvent, detectInconsistencies, DEFAULT_ACTIVITY_POLICY } from "./activity-policy.js";
import type { ActivityPolicy } from "./activity-policy.js";
import type { RawEvent, SessionForAnalysis } from "./models.js";

const defaultPolicy: ActivityPolicy = {
  idleThresholdSeconds: 300,
  requireInputInActiveWindow: false,
  inputDensityEnabled: false,
  inputDensityMinEventsPerMin: 3,
};

function makeSession(overrides: Partial<SessionForAnalysis> = {}): SessionForAnalysis {
  const start = new Date("2026-05-19T09:00:00Z");
  const end = new Date("2026-05-19T10:00:00Z");
  return {
    startedAt: start,
    endedAt: end,
    activeSeconds: 3600,
    idleSeconds: 0,
    events: [],
    ...overrides,
  };
}

function makeEvent(overrides: Partial<RawEvent> = {}): RawEvent {
  return {
    idempotencyKey: "test-key",
    occurredAt: new Date("2026-05-19T09:00:00Z"),
    userId: "user-1",
    matterId: "matter-1",
    agentInstanceId: "agent-1",
    durationSeconds: 30,
    processName: "WINWORD.EXE",
    windowTitleHash: "abc123",
    hadInput: true,
    hadInputInActiveWindow: true,
    isIdle: false,
    isPausedByUser: false,
    powerState: "awake",
    agentVersion: "1.0.0",
    ...overrides,
  };
}

describe("isActiveEvent", () => {
  it("event with system idle time exceeding threshold is inactive", () => {
    const event = makeEvent({ isIdle: true });
    expect(isActiveEvent(event, defaultPolicy)).toBe(false);
  });

  it("event with no system input is inactive", () => {
    const event = makeEvent({ hadInput: false, hadInputInActiveWindow: false });
    expect(isActiveEvent(event, defaultPolicy)).toBe(false);
  });

  it("event paused by user is inactive regardless of input", () => {
    const event = makeEvent({ isPausedByUser: true, hadInput: true, isIdle: false });
    expect(isActiveEvent(event, defaultPolicy)).toBe(false);
  });

  it("event with input outside active window is inactive when layer 3 is enabled", () => {
    const layer3Policy: ActivityPolicy = { ...defaultPolicy, requireInputInActiveWindow: true };
    const event = makeEvent({ hadInput: true, hadInputInActiveWindow: false });
    expect(isActiveEvent(event, layer3Policy)).toBe(false);
  });

  it("event with input outside active window is active when layer 3 is disabled", () => {
    const event = makeEvent({ hadInput: true, hadInputInActiveWindow: false });
    expect(isActiveEvent(event, defaultPolicy)).toBe(true);
  });

  it("event satisfying all conditions is active", () => {
    const event = makeEvent();
    expect(isActiveEvent(event, defaultPolicy)).toBe(true);
  });
});

describe("detectInconsistencies", () => {
  it("session longer than 6 hours with no idle seconds gets LONG_SESSION_NO_IDLE flag", () => {
    const session = makeSession({
      startedAt: new Date("2026-05-19T09:00:00Z"),
      endedAt: new Date("2026-05-19T15:01:00Z"),
      activeSeconds: 6 * 3600 + 60,
      idleSeconds: 0,
    });
    const flags = detectInconsistencies(session, defaultPolicy);
    expect(flags).toContain("LONG_SESSION_NO_IDLE");
  });

  it("session of exactly 6 hours with no idle does not get flagged", () => {
    const session = makeSession({
      startedAt: new Date("2026-05-19T09:00:00Z"),
      endedAt: new Date("2026-05-19T15:00:00Z"),
      activeSeconds: 6 * 3600,
      idleSeconds: 0,
    });
    const flags = detectInconsistencies(session, defaultPolicy);
    expect(flags).not.toContain("LONG_SESSION_NO_IDLE");
  });

  it("session spanning more than 12 active hours in a day gets EXCESSIVE_DAILY_HOURS flag", () => {
    const session = makeSession({
      activeSeconds: 12 * 3600 + 1,
    });
    const flags = detectInconsistencies(session, defaultPolicy);
    expect(flags).toContain("EXCESSIVE_DAILY_HOURS");
  });

  it("session with exactly 12 active hours does not get flagged", () => {
    const session = makeSession({ activeSeconds: 12 * 3600 });
    const flags = detectInconsistencies(session, defaultPolicy);
    expect(flags).not.toContain("EXCESSIVE_DAILY_HOURS");
  });

  it("session with exactly periodic input pattern gets SUSPICIOUS_INPUT_PATTERN flag when density enabled", () => {
    const densityPolicy: ActivityPolicy = { ...defaultPolicy, inputDensityEnabled: true };
    const baseTime = new Date("2026-05-19T09:00:00Z").getTime();
    const events: SessionForAnalysis["events"] = Array.from({ length: 10 }, (_, i) => ({
      occurredAt: new Date(baseTime + i * 60_000),
      hadInput: true,
      durationSeconds: 30,
    }));
    const session = makeSession({ events });
    const flags = detectInconsistencies(session, densityPolicy);
    expect(flags).toContain("SUSPICIOUS_INPUT_PATTERN");
  });

  it("session with varied input timing does not get suspicious flag", () => {
    const densityPolicy: ActivityPolicy = { ...defaultPolicy, inputDensityEnabled: true };
    const baseTime = new Date("2026-05-19T09:00:00Z").getTime();
    const offsets = [0, 5_000, 23_000, 41_000, 78_000, 95_000, 130_000];
    const events: SessionForAnalysis["events"] = offsets.map((offset) => ({
      occurredAt: new Date(baseTime + offset),
      hadInput: true,
      durationSeconds: 30,
    }));
    const session = makeSession({ events });
    const flags = detectInconsistencies(session, densityPolicy);
    expect(flags).not.toContain("SUSPICIOUS_INPUT_PATTERN");
  });
});
