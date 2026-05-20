import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, type LocalDb } from "../storage/db.js";
import { syncActivityPolicy } from "./policy-sync.js";

let db: LocalDb;

beforeEach(() => {
  db = createDb(":memory:");
});

function readPolicy() {
  return db.raw
    .prepare("SELECT idleThresholdSeconds, requireInputInActiveWindow, inputDensityEnabled FROM agent_policy WHERE id = 1")
    .get() as { idleThresholdSeconds: number; requireInputInActiveWindow: number; inputDensityEnabled: number };
}

describe("syncActivityPolicy", () => {
  it("does nothing when token is missing", async () => {
    const fetchMock = vi.fn();
    await syncActivityPolicy({
      db,
      apiBase: "http://backend",
      getToken: async () => null,
      fetch: fetchMock as typeof globalThis.fetch,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(readPolicy()).toEqual({
      idleThresholdSeconds: 300,
      requireInputInActiveWindow: 0,
      inputDensityEnabled: 0,
    });
  });

  it("does nothing when backend responds non-ok", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false });

    await syncActivityPolicy({
      db,
      apiBase: "http://backend",
      getToken: async () => "token",
      fetch: fetchMock as typeof globalThis.fetch,
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(readPolicy()).toEqual({
      idleThresholdSeconds: 300,
      requireInputInActiveWindow: 0,
      inputDensityEnabled: 0,
    });
  });

  it("updates local policy cache on success", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        idleThresholdSeconds: 420,
        requireInputInActiveWindow: true,
        inputDensityEnabled: true,
      }),
    });

    await syncActivityPolicy({
      db,
      apiBase: "http://backend",
      getToken: async () => "token",
      fetch: fetchMock as typeof globalThis.fetch,
    });

    expect(readPolicy()).toEqual({
      idleThresholdSeconds: 420,
      requireInputInActiveWindow: 1,
      inputDensityEnabled: 1,
    });
  });

  it("swallows network errors and keeps existing policy", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));

    await syncActivityPolicy({
      db,
      apiBase: "http://backend",
      getToken: async () => "token",
      fetch: fetchMock as typeof globalThis.fetch,
    });

    expect(readPolicy()).toEqual({
      idleThresholdSeconds: 300,
      requireInputInActiveWindow: 0,
      inputDensityEnabled: 0,
    });
  });
});
