import { describe, it, expect, beforeEach, vi } from "vitest";
import { createUploader, type UploaderDeps } from "./uploader.js";
import { createDb } from "../storage/db.js";
import type { LocalDb } from "../storage/db.js";

let db: LocalDb;

function makeRawRow(overrides: Record<string, unknown> = {}) {
  return {
    idempotencyKey: crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
    matterId: null,
    agentInstanceId: "inst-1",
    durationSeconds: 30,
    processName: "WINWORD.EXE",
    windowTitle: null,
    windowTitleHash: null,
    hadInput: 1,
    hadInputInActiveWindow: 1,
    isIdle: 0,
    isPausedByUser: 0,
    powerState: "awake",
    agentVersion: "1.0.0",
    activityPolicyVersion: "default",
    synced: 0,
    attempts: 0,
    ...overrides,
  };
}

beforeEach(() => {
  db = createDb(":memory:");
});

function makeDeps(fetchImpl: UploaderDeps["fetch"]): UploaderDeps {
  return {
    db,
    apiBase: "http://backend",
    getToken: async () => "tok",
    agentInstanceId: "inst-1",
    agentVersion: "1.0.0",
    batchSize: 10,
    maxAttempts: 3,
    fetch: fetchImpl,
  };
}

describe("upload", () => {
  it("does nothing when there are no unsynced events", async () => {
    const fetchMock = vi.fn();
    const { upload } = createUploader(makeDeps(fetchMock));
    await upload();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("POSTs unsynced events and marks them synced on success", async () => {
    db.insertEvent({
      idempotencyKey: "key-1",
      occurredAt: new Date(),
      matterId: null,
      agentInstanceId: "inst-1",
      durationSeconds: 30,
      processName: "chrome.exe",
      windowTitle: null,
      windowTitleHash: null,
      hadInput: true,
      hadInputInActiveWindow: true,
      isIdle: false,
      isPausedByUser: false,
      powerState: "awake",
      agentVersion: "1.0.0",
      activityPolicyVersion: "default",
    });

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ accepted: 1 }) });
    const { upload } = createUploader(makeDeps(fetchMock));
    await upload();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(db.getUnsyncedEvents(10)).toHaveLength(0);
  });

  it("does not mark events as synced when the request fails", async () => {
    db.insertEvent({
      idempotencyKey: "key-fail",
      occurredAt: new Date(),
      matterId: null,
      agentInstanceId: "inst-1",
      durationSeconds: 30,
      processName: "chrome.exe",
      windowTitle: null,
      windowTitleHash: null,
      hadInput: true,
      hadInputInActiveWindow: true,
      isIdle: false,
      isPausedByUser: false,
      powerState: "awake",
      agentVersion: "1.0.0",
      activityPolicyVersion: "default",
    });

    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    const { upload } = createUploader(makeDeps(fetchMock));
    await upload();

    expect(db.getUnsyncedEvents(10)).toHaveLength(1);
  });

  it("sends the correct payload shape", async () => {
    db.insertEvent({
      idempotencyKey: "key-shape",
      occurredAt: new Date("2026-01-15T09:00:00Z"),
      matterId: "m-1",
      agentInstanceId: "inst-1",
      durationSeconds: 30,
      processName: "WINWORD.EXE",
      windowTitle: null,
      windowTitleHash: "abc123",
      hadInput: true,
      hadInputInActiveWindow: false,
      isIdle: false,
      isPausedByUser: false,
      powerState: "awake",
      agentVersion: "1.0.0",
      activityPolicyVersion: "default",
    });

    let capturedBody: unknown;
    const fetchMock = vi.fn().mockImplementation(async (_url: string, opts: RequestInit) => {
      capturedBody = JSON.parse(opts.body as string);
      return { ok: true, json: async () => ({ accepted: 1 }) };
    });

    const { upload } = createUploader(makeDeps(fetchMock));
    await upload();

    const body = capturedBody as { agentInstanceId: string; agentVersion: string; events: unknown[] };
    expect(body.agentInstanceId).toBe("inst-1");
    expect(body.agentVersion).toBe("1.0.0");
    expect(body.events).toHaveLength(1);
    const ev = body.events[0] as Record<string, unknown>;
    expect(ev["idempotencyKey"]).toBe("key-shape");
    expect(ev["matterId"]).toBe("m-1");
    expect(ev["windowTitleHash"]).toBe("abc123");
  });
});
