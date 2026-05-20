import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "../lib/prisma.js";
import { runRetention } from "./retention.js";
import { cleanAll } from "../test/setup.js";

let userId: string;
let agentInstanceId: string;

beforeEach(async () => {
  await cleanAll();

  const org = await prisma.organization.create({ data: { name: "Firma" } });
  await prisma.agentPolicy.create({ data: { organizationId: org.id } });

  const user = await prisma.user.create({
    data: {
      organizationId: org.id,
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
});

function makeEvent(occurredAt: Date, extra?: { idempotencyKey?: string }) {
  return {
    userId,
    agentInstanceId,
    matterId: null,
    occurredAt,
    durationSeconds: 30,
    processName: "WINWORD.EXE",
    hadInput: true,
    hadInputInActiveWindow: true,
    isIdle: false,
    isPausedByUser: false,
    powerState: "awake",
    activityPolicyVersion: "default",
    agentVersion: "1.0.0",
    idempotencyKey: extra?.idempotencyKey ?? crypto.randomUUID(),
  };
}

describe("runRetention", () => {
  it("deletes events older than 90 days", async () => {
    const old = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
    await prisma.timeTrackEvent.create({ data: makeEvent(old) });

    await runRetention();

    expect(await prisma.timeTrackEvent.count()).toBe(0);
  });

  it("keeps events newer than 90 days", async () => {
    const recent = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await prisma.timeTrackEvent.create({ data: makeEvent(recent) });

    await runRetention();

    expect(await prisma.timeTrackEvent.count()).toBe(1);
  });

  it("deletes sessions and DRAFT entries older than 90 days but keeps APPROVED entries", async () => {
    const old = new Date(Date.now() - 95 * 24 * 60 * 60 * 1000);

    const oldSession = await prisma.timeTrackSession.create({
      data: {
        userId,
        matterId: null,
        startedAt: old,
        endedAt: new Date(old.getTime() + 3600_000),
        activeSeconds: 3600,
        idleSeconds: 0,
        primaryProcess: "WINWORD.EXE",
        inconsistencyFlags: [],
        finalized: true,
      },
    });

    // DRAFT entry — should be purged
    await prisma.timeTrackEntry.create({
      data: {
        userId,
        matterId: null,
        primaryProcess: "WINWORD.EXE",
        sessionIds: [oldSession.id],
        startedAt: old,
        endedAt: new Date(old.getTime() + 3600_000),
        billableSeconds: 3600,
        status: "DRAFT",
      },
    });

    // APPROVED entry — must be kept (5 year legal retention)
    await prisma.timeTrackEntry.create({
      data: {
        userId,
        matterId: null,
        primaryProcess: "WINWORD.EXE",
        sessionIds: [],
        startedAt: old,
        endedAt: new Date(old.getTime() + 1800_000),
        billableSeconds: 1800,
        status: "APPROVED",
      },
    });

    await runRetention();

    expect(await prisma.timeTrackSession.count()).toBe(0);
    const entries = await prisma.timeTrackEntry.findMany();
    expect(entries).toHaveLength(1);
    expect(entries[0]!.status).toBe("APPROVED");
  });
});
