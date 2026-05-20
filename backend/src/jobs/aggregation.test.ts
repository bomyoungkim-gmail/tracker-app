import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "../lib/prisma.js";
import { runAggregation } from "./aggregation.js";
import { cleanAll } from "../test/setup.js";

let userId: string;
let orgId: string;
let agentInstanceId: string;
let matterId: string;

beforeEach(async () => {
  await cleanAll();

  const org = await prisma.organization.create({ data: { name: "Firma" } });
  orgId = org.id;
  await prisma.agentPolicy.create({ data: { organizationId: orgId } });

  const user = await prisma.user.create({
    data: {
      organizationId: orgId,
      email: "lawyer@firma.com",
      passwordHash: "hash",
      name: "Ana",
      role: "LAWYER",
    },
  });
  userId = user.id;

  const instance = await prisma.agentInstance.create({
    data: { userId, platform: "win32", osVersion: "11", agentVersion: "1.0.0" },
  });
  agentInstanceId = instance.id;

  const client = await prisma.client.create({ data: { organizationId: orgId, name: "Cliente" } });
  const matter = await prisma.matter.create({ data: { clientId: client.id, name: "Caso" } });
  matterId = matter.id;
});

function makeRawEvent(opts: {
  occurredAt: Date;
  durationSeconds?: number;
  matterId?: string | null;
  processName?: string;
  hadInput?: boolean;
  isIdle?: boolean;
  idempotencyKey?: string;
}) {
  return {
    userId,
    agentInstanceId,
    matterId: opts.matterId ?? matterId,
    occurredAt: opts.occurredAt,
    durationSeconds: opts.durationSeconds ?? 30,
    processName: opts.processName ?? "WINWORD.EXE",
    hadInput: opts.hadInput ?? true,
    hadInputInActiveWindow: opts.hadInput ?? true,
    isIdle: opts.isIdle ?? false,
    isPausedByUser: false,
    powerState: "awake",
    activityPolicyVersion: "default",
    agentVersion: "1.0.0",
    idempotencyKey: opts.idempotencyKey ?? crypto.randomUUID(),
  };
}

describe("runAggregation", () => {
  it("groups contiguous events into one session", async () => {
    const t0 = new Date("2026-01-01T09:00:00Z");
    const t1 = new Date("2026-01-01T09:00:30Z"); // 30s gap — contiguous
    const t2 = new Date("2026-01-01T09:01:00Z"); // 30s gap — contiguous

    await prisma.timeTrackEvent.createMany({
      data: [
        makeRawEvent({ occurredAt: t0 }),
        makeRawEvent({ occurredAt: t1 }),
        makeRawEvent({ occurredAt: t2 }),
      ],
    });

    await runAggregation();

    expect(await prisma.timeTrackSession.count()).toBe(1);
    const session = await prisma.timeTrackSession.findFirstOrThrow();
    expect(session.userId).toBe(userId);
    expect(session.matterId).toBe(matterId);
  });

  it("splits events with gap > 2min into separate sessions", async () => {
    const t0 = new Date("2026-01-01T09:00:00Z");
    const t1 = new Date("2026-01-01T09:03:00Z"); // 3min gap — new session

    await prisma.timeTrackEvent.createMany({
      data: [
        makeRawEvent({ occurredAt: t0 }),
        makeRawEvent({ occurredAt: t1 }),
      ],
    });

    await runAggregation();

    expect(await prisma.timeTrackSession.count()).toBe(2);
  });

  it("computes activeSeconds excluding idle events", async () => {
    const t0 = new Date("2026-01-01T09:00:00Z");
    const t1 = new Date("2026-01-01T09:00:30Z");
    const t2 = new Date("2026-01-01T09:01:00Z");

    await prisma.timeTrackEvent.createMany({
      data: [
        makeRawEvent({ occurredAt: t0, durationSeconds: 30, isIdle: false }),
        makeRawEvent({ occurredAt: t1, durationSeconds: 30, isIdle: true }),  // idle — not counted
        makeRawEvent({ occurredAt: t2, durationSeconds: 30, isIdle: false }),
      ],
    });

    await runAggregation();

    const session = await prisma.timeTrackSession.findFirstOrThrow();
    expect(session.activeSeconds).toBe(60); // only 2 active events × 30s
    expect(session.idleSeconds).toBe(30);
  });

  it("flags session with EXCESSIVE_DAILY_HOURS when activeSeconds > 12h", async () => {
    // Inject a session directly to test flag logic without creating 1440 events
    const session = await prisma.timeTrackSession.create({
      data: {
        userId,
        matterId,
        startedAt: new Date("2026-01-01T06:00:00Z"),
        endedAt: new Date("2026-01-01T19:00:00Z"),
        activeSeconds: 13 * 3600, // 13h active
        idleSeconds: 0,
        primaryProcess: "WINWORD.EXE",
        inconsistencyFlags: [],
        finalized: false,
      },
    });

    await runAggregation({ reflagOnly: true });

    const updated = await prisma.timeTrackSession.findUniqueOrThrow({ where: { id: session.id } });
    expect(updated.inconsistencyFlags).toContain("EXCESSIVE_DAILY_HOURS");
  });

  it("creates one DRAFT entry per finalized session", async () => {
    const t0 = new Date("2026-01-01T09:00:00Z");
    await prisma.timeTrackEvent.createMany({
      data: [makeRawEvent({ occurredAt: t0 })],
    });

    await runAggregation({ finalizeAll: true });

    const entries = await prisma.timeTrackEntry.findMany();
    expect(entries).toHaveLength(1);
    expect(entries[0]!.status).toBe("DRAFT");
    expect(entries[0]!.userId).toBe(userId);
    expect(entries[0]!.matterId).toBe(matterId);
  });

  it("flags session with ENTRY_NO_DESCRIPTION when promoted entry has no description", async () => {
    const t0 = new Date("2026-01-01T09:00:00Z");
    await prisma.timeTrackEvent.createMany({
      data: [makeRawEvent({ occurredAt: t0 })],
    });

    await runAggregation({ finalizeAll: true });

    const session = await prisma.timeTrackSession.findFirstOrThrow();
    expect(session.inconsistencyFlags).toContain("ENTRY_NO_DESCRIPTION");
  });

  it("does NOT flag ENTRY_NO_DESCRIPTION when entry description is set", async () => {
    const t0 = new Date("2026-01-01T09:00:00Z");
    await prisma.timeTrackEvent.createMany({
      data: [makeRawEvent({ occurredAt: t0 })],
    });

    await runAggregation({ finalizeAll: true });

    // Simulate user setting description after promotion
    const entry = await prisma.timeTrackEntry.findFirstOrThrow();
    await prisma.timeTrackEntry.update({
      where: { id: entry.id },
      data: { description: "Reunião com cliente X" },
    });

    // Re-run aggregation — flag should be cleared since description now exists
    await runAggregation({ reflagOnly: true });

    const session = await prisma.timeTrackSession.findFirstOrThrow();
    expect(session.inconsistencyFlags).not.toContain("ENTRY_NO_DESCRIPTION");
  });
});
