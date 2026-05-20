import { describe, it, expect } from "vitest";
import { buildEvent, normalizeWindowTitle, hashWindowTitle } from "./event-builder.js";

const BASE = {
  agentInstanceId: "inst-1",
  matterId: null as string | null,
  processName: "WINWORD.EXE",
  windowTitle: "Documento.docx - Word",
  hadInput: true,
  hadInputInActiveWindow: true,
  idleSeconds: 10,
  isPausedByUser: false,
  powerState: "awake" as const,
  agentVersion: "1.0.0",
  activityPolicyVersion: "default",
  idleThresholdSeconds: 300,
};

describe("buildEvent", () => {
  it("builds a complete RawEvent with isIdle=false when below threshold", () => {
    const event = buildEvent(BASE);
    expect(event.isIdle).toBe(false);
    expect(event.hadInput).toBe(true);
    expect(event.processName).toBe("WINWORD.EXE");
    expect(event.agentVersion).toBe("1.0.0");
    expect(event.idempotencyKey).toBeTruthy();
    expect(event.occurredAt).toBeInstanceOf(Date);
    expect(event.durationSeconds).toBe(30);
  });

  it("sets isIdle=true when idleSeconds >= idleThresholdSeconds", () => {
    const event = buildEvent({ ...BASE, idleSeconds: 300 });
    expect(event.isIdle).toBe(true);
  });

  it("sets isIdle=true when idleSeconds > idleThresholdSeconds", () => {
    const event = buildEvent({ ...BASE, idleSeconds: 600 });
    expect(event.isIdle).toBe(true);
  });

  it("includes windowTitleHash when windowTitle is present", () => {
    const event = buildEvent(BASE);
    expect(event.windowTitleHash).toBeTruthy();
    expect(typeof event.windowTitleHash).toBe("string");
    expect(event.windowTitleHash).toHaveLength(64); // SHA-256 hex
  });

  it("windowTitleHash is null when windowTitle is null", () => {
    const event = buildEvent({ ...BASE, windowTitle: null });
    expect(event.windowTitleHash).toBeNull();
  });

  it("generates unique idempotencyKey per call", () => {
    const a = buildEvent(BASE);
    const b = buildEvent(BASE);
    expect(a.idempotencyKey).not.toBe(b.idempotencyKey);
  });

  it("forwards matterId (null or set)", () => {
    const withMatter = buildEvent({ ...BASE, matterId: "matter-123" });
    const noMatter = buildEvent({ ...BASE, matterId: null });
    expect(withMatter.matterId).toBe("matter-123");
    expect(noMatter.matterId).toBeNull();
  });
});

describe("normalizeWindowTitle", () => {
  it("lowercases and trims the title", () => {
    expect(normalizeWindowTitle("  Hello World  ")).toBe("hello world");
  });

  it("returns null for null input", () => {
    expect(normalizeWindowTitle(null)).toBeNull();
  });
});

describe("hashWindowTitle", () => {
  it("produces consistent SHA-256 hex for the same input", () => {
    const h1 = hashWindowTitle("documento.docx - word");
    const h2 = hashWindowTitle("documento.docx - word");
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
  });

  it("produces different hashes for different titles", () => {
    expect(hashWindowTitle("a")).not.toBe(hashWindowTitle("b"));
  });
});
