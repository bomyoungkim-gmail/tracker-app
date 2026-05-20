import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, type LocalDb } from "../storage/db.js";
import { syncMatters } from "./matters-sync.js";

let db: LocalDb;

beforeEach(() => {
  db = createDb(":memory:");
});

describe("syncMatters", () => {
  it("does nothing when token is missing", async () => {
    const fetchMock = vi.fn();

    await syncMatters({
      db,
      apiBase: "http://backend",
      getToken: async () => null,
      fetch: fetchMock as typeof globalThis.fetch,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.getActiveMatters()).toEqual([]);
  });

  it("stops when clients endpoint fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false });

    await syncMatters({
      db,
      apiBase: "http://backend",
      getToken: async () => "token",
      fetch: fetchMock as typeof globalThis.fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(db.getActiveMatters()).toEqual([]);
  });

  it("upserts matters and applies recently archived callback", async () => {
    const archivedSpy = vi.fn();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [{ id: "c1", name: "Cliente 1" }],
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            id: "m-active",
            name: "Matter Ativo",
            matchPatterns: ["winword*"],
            client: { id: "c1", name: "Cliente 1" },
            archivedAt: null,
          },
          {
            id: "m-archived",
            name: "Matter Arquivado",
            matchPatterns: [],
            client: { id: "c1", name: "Cliente 1" },
            archivedAt: "2026-05-20T00:00:00Z",
          },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [{ id: "m-active" }],
      });

    await syncMatters({
      db,
      apiBase: "http://backend",
      getToken: async () => "token",
      fetch: fetchMock as typeof globalThis.fetch,
      onMatterArchived: archivedSpy,
    });

    // Active list excludes archived records
    expect(db.getActiveMatters().map((m) => m.id)).toEqual([]);

    // Both records persisted in cache with archived flag
    const rows = db.raw
      .prepare("SELECT id, archived FROM matters_cache ORDER BY id ASC")
      .all() as Array<{ id: string; archived: number }>;
    expect(rows).toEqual([
      { id: "m-active", archived: 1 },
      { id: "m-archived", archived: 1 },
    ]);
    expect(archivedSpy).toHaveBeenCalledWith("m-active");
  });
});
