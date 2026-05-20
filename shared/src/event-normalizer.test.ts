import { describe, it, expect } from "vitest";
import { normalizeEvent } from "./event-normalizer.js";
import type { RawEvent } from "./models.js";

type OptionalFields = "windowTitleHash" | "hadInputInActiveWindow" | "activityPolicyVersion";
type MakeRawOverrides = Partial<Omit<RawEvent, OptionalFields>> & {
  windowTitleHash?: string | null | undefined;
  hadInputInActiveWindow?: boolean | undefined;
  activityPolicyVersion?: string | undefined;
};

function makeRaw(overrides: MakeRawOverrides = {}): RawEvent {
  const { windowTitleHash, hadInputInActiveWindow, activityPolicyVersion, ...rest } = overrides;
  const base: RawEvent = {
    idempotencyKey: "key-1",
    occurredAt: new Date("2026-05-19T09:00:00Z"),
    userId: "user-1",
    matterId: "matter-1",
    agentInstanceId: "agent-1",
    durationSeconds: 30,
    processName: "WINWORD.EXE",
    hadInput: true,
    isIdle: false,
    isPausedByUser: false,
    powerState: "awake",
    agentVersion: "1.0.0",
    windowTitleHash: "abc123",
    hadInputInActiveWindow: true,
    activityPolicyVersion: "1.0.0",
    ...rest,
  };
  if ("windowTitleHash" in overrides) {
    if (windowTitleHash === undefined) { delete base.windowTitleHash; }
    else { base.windowTitleHash = windowTitleHash; }
  }
  if ("hadInputInActiveWindow" in overrides) {
    if (hadInputInActiveWindow === undefined) { delete base.hadInputInActiveWindow; }
    else { base.hadInputInActiveWindow = hadInputInActiveWindow; }
  }
  if ("activityPolicyVersion" in overrides) {
    if (activityPolicyVersion === undefined) { delete base.activityPolicyVersion; }
    else { base.activityPolicyVersion = activityPolicyVersion; }
  }
  return base;
}

const noArchivedMatters = { archivedMatterIds: new Set<string>() };

describe("normalizeEvent", () => {
  it("sets matterId to null when matter is archived", () => {
    const raw = makeRaw({ matterId: "archived-matter" });
    const archivedMatterIds = new Set(["archived-matter"]);
    const result = normalizeEvent(raw, { archivedMatterIds });
    expect(result.matterId).toBeNull();
  });

  it("preserves matterId when matter is active", () => {
    const raw = makeRaw({ matterId: "active-matter" });
    const result = normalizeEvent(raw, noArchivedMatters);
    expect(result.matterId).toBe("active-matter");
  });

  it("sets windowTitleHash to null when absent (old agent)", () => {
    const raw = makeRaw({ windowTitleHash: undefined });
    const result = normalizeEvent(raw, noArchivedMatters);
    expect(result.windowTitleHash).toBeNull();
  });

  it("preserves windowTitleHash when present", () => {
    const raw = makeRaw({ windowTitleHash: "hash-xyz" });
    const result = normalizeEvent(raw, noArchivedMatters);
    expect(result.windowTitleHash).toBe("hash-xyz");
  });

  it("falls back hadInputInActiveWindow to hadInput when absent (old agent)", () => {
    const raw = makeRaw({ hadInputInActiveWindow: undefined, hadInput: true });
    const result = normalizeEvent(raw, noArchivedMatters);
    expect(result.hadInputInActiveWindow).toBe(true);
  });

  it("falls back hadInputInActiveWindow to false when hadInput is false", () => {
    const raw = makeRaw({ hadInputInActiveWindow: undefined, hadInput: false });
    const result = normalizeEvent(raw, noArchivedMatters);
    expect(result.hadInputInActiveWindow).toBe(false);
  });

  it("sets activityPolicyVersion to default when absent (old agent)", () => {
    const raw = makeRaw({ activityPolicyVersion: undefined });
    const result = normalizeEvent(raw, noArchivedMatters);
    expect(result.activityPolicyVersion).toBe("default");
  });

  it("valid event with all fields passes through unchanged", () => {
    const raw = makeRaw();
    const result = normalizeEvent(raw, noArchivedMatters);
    expect(result.matterId).toBe("matter-1");
    expect(result.windowTitleHash).toBe("abc123");
    expect(result.hadInputInActiveWindow).toBe(true);
    expect(result.activityPolicyVersion).toBe("1.0.0");
  });
});
