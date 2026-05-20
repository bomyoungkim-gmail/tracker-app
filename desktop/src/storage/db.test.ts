import { describe, it, expect, beforeEach } from "vitest";
import { createDb, type LocalDb } from "./db.js";

let db: LocalDb;

beforeEach(() => {
  db = createDb(":memory:");
});

describe("createDb", () => {
  it("creates the events table", () => {
    const tables = db.raw
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as { name: string }[];
    const names = tables.map((t) => t.name);
    expect(names).toContain("events");
    expect(names).toContain("matters_cache");
  });
});

describe("insertEvent / getUnsyncedEvents", () => {
  it("inserts event with synced=false and retrieves it", () => {
    db.insertEvent({
      idempotencyKey: "key-1",
      occurredAt: new Date("2026-01-15T09:00:00Z"),
      matterId: null,
      agentInstanceId: "inst-1",
      durationSeconds: 30,
      processName: "WINWORD.EXE",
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

    const events = db.getUnsyncedEvents(10);
    expect(events).toHaveLength(1);
    expect(events[0]!.idempotencyKey).toBe("key-1");
    expect(events[0]!.synced).toBe(0);
  });

  it("respects the limit parameter", () => {
    for (let i = 0; i < 5; i++) {
      db.insertEvent({
        idempotencyKey: `key-${i}`,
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
    }
    expect(db.getUnsyncedEvents(3)).toHaveLength(3);
  });
});

describe("markSynced", () => {
  it("marks events as synced — they no longer appear in getUnsyncedEvents", () => {
    db.insertEvent({
      idempotencyKey: "key-a",
      occurredAt: new Date(),
      matterId: null,
      agentInstanceId: "inst-1",
      durationSeconds: 30,
      processName: "chrome.exe",
      windowTitle: null,
      windowTitleHash: null,
      hadInput: false,
      hadInputInActiveWindow: false,
      isIdle: false,
      isPausedByUser: false,
      powerState: "awake",
      agentVersion: "1.0.0",
      activityPolicyVersion: "default",
    });

    db.markSynced(["key-a"]);
    expect(db.getUnsyncedEvents(10)).toHaveLength(0);
  });
});

describe("upsertMatter / getActiveMatters", () => {
  it("stores and retrieves active matters", () => {
    db.upsertMatter({ id: "m-1", name: "Caso 1", clientId: "c-1", clientName: "Cliente A", archived: false, matchPatterns: [] });
    db.upsertMatter({ id: "m-2", name: "Caso 2", clientId: "c-1", clientName: "Cliente A", archived: false, matchPatterns: [] });

    const matters = db.getActiveMatters();
    expect(matters).toHaveLength(2);
  });

  it("upsert updates existing matter", () => {
    db.upsertMatter({ id: "m-1", name: "Caso 1", clientId: "c-1", clientName: "Cliente A", archived: false, matchPatterns: [] });
    db.upsertMatter({ id: "m-1", name: "Caso Renomeado", clientId: "c-1", clientName: "Cliente A", archived: false, matchPatterns: [] });

    const matters = db.getActiveMatters();
    expect(matters).toHaveLength(1);
    expect(matters[0]!.name).toBe("Caso Renomeado");
  });

  it("getActiveMatters excludes archived matters", () => {
    db.upsertMatter({ id: "m-1", name: "Ativo", clientId: "c-1", clientName: "X", archived: false, matchPatterns: [] });
    db.upsertMatter({ id: "m-2", name: "Arquivado", clientId: "c-1", clientName: "X", archived: true, matchPatterns: [] });

    expect(db.getActiveMatters()).toHaveLength(1);
    expect(db.getActiveMatters()[0]!.name).toBe("Ativo");
  });

  it("markMatterArchived sets archived=true", () => {
    db.upsertMatter({ id: "m-1", name: "Caso", clientId: "c-1", clientName: "X", archived: false, matchPatterns: [] });
    db.markMatterArchived("m-1");

    expect(db.getActiveMatters()).toHaveLength(0);
  });
});

describe("recordMatterConfirmation / getLearnedMatter", () => {
  it("returns null before threshold reached", () => {
    db.recordMatterConfirmation("WINWORD.EXE", "m-1");
    db.recordMatterConfirmation("WINWORD.EXE", "m-1");
    expect(db.getLearnedMatter("WINWORD.EXE")).toBeNull();
  });

  it("returns matterId after 3 confirmations", () => {
    db.recordMatterConfirmation("WINWORD.EXE", "m-1");
    db.recordMatterConfirmation("WINWORD.EXE", "m-1");
    db.recordMatterConfirmation("WINWORD.EXE", "m-1");
    expect(db.getLearnedMatter("WINWORD.EXE")).toBe("m-1");
  });

  it("resets count when matter changes", () => {
    db.recordMatterConfirmation("chrome.exe", "m-1");
    db.recordMatterConfirmation("chrome.exe", "m-1");
    db.recordMatterConfirmation("chrome.exe", "m-1");
    // user switches to different matter — reset
    db.recordMatterConfirmation("chrome.exe", "m-2");
    expect(db.getLearnedMatter("chrome.exe")).toBeNull();
  });
});
