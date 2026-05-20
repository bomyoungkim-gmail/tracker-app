import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { cleanAll } from "../test/setup.js";

const app = createApp();

let token: string;
let userId: string;
let orgId: string;
let matterId: string;

beforeEach(async () => {
  await cleanAll();

  const reg = await request(app).post("/auth/register").send({
    email: "lawyer@firma.com",
    password: "senha1234",
    name: "Ana Silva",
    organizationName: "Firma Teste",
  });
  token = reg.body.accessToken;
  userId = reg.body.user.id;
  orgId = reg.body.user.organizationId;

  const client = await prisma.client.create({ data: { organizationId: orgId, name: "Cliente" } });
  const matter = await prisma.matter.create({ data: { clientId: client.id, name: "Caso" } });
  matterId = matter.id;
});

function makeEntry(overrides: Record<string, unknown> = {}) {
  return {
    userId,
    matterId,
    sessionIds: [],
    startedAt: new Date("2026-01-15T09:00:00Z"),
    endedAt: new Date("2026-01-15T10:00:00Z"),
    billableSeconds: 3600,
    status: "DRAFT" as const,
    ...overrides,
  };
}

describe("POST /submissions", () => {
  it("creates a submission and marks entries as SUBMITTED", async () => {
    const e1 = await prisma.timeTrackEntry.create({ data: makeEntry() });
    const e2 = await prisma.timeTrackEntry.create({ data: makeEntry() });

    const res = await request(app)
      .post("/submissions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        entryIds: [e1.id, e2.id],
        periodStart: "2026-01-01",
        periodEnd: "2026-01-31",
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("PENDING");
    expect(res.body.totalSeconds).toBe(7200);

    const entries = await prisma.timeTrackEntry.findMany({ where: { id: { in: [e1.id, e2.id] } } });
    expect(entries.every((e) => e.status === "SUBMITTED")).toBe(true);
    expect(entries.every((e) => e.submissionId === res.body.id)).toBe(true);
  });

  it("rejects entryIds belonging to another user with 403", async () => {
    const otherOrg = await prisma.organization.create({ data: { name: "Outra" } });
    const otherUser = await prisma.user.create({
      data: { organizationId: otherOrg.id, email: "outro@x.com", passwordHash: "h", name: "X", role: "LAWYER" },
    });
    const foreignEntry = await prisma.timeTrackEntry.create({
      data: makeEntry({ userId: otherUser.id }),
    });

    const res = await request(app)
      .post("/submissions")
      .set("Authorization", `Bearer ${token}`)
      .send({ entryIds: [foreignEntry.id], periodStart: "2026-01-01", periodEnd: "2026-01-31" });

    expect(res.status).toBe(403);
  });

  it("rejects already-submitted entries with 409", async () => {
    const entry = await prisma.timeTrackEntry.create({ data: makeEntry({ status: "SUBMITTED" }) });

    const res = await request(app)
      .post("/submissions")
      .set("Authorization", `Bearer ${token}`)
      .send({ entryIds: [entry.id], periodStart: "2026-01-01", periodEnd: "2026-01-31" });

    expect(res.status).toBe(409);
  });
});

describe("GET /submissions", () => {
  it("returns submissions for the authenticated user", async () => {
    await prisma.timesheetSubmission.createMany({
      data: [
        {
          userId,
          organizationId: orgId,
          periodStart: new Date("2026-01-01"),
          periodEnd: new Date("2026-01-31"),
          totalSeconds: 3600,
          billableSeconds: 3600,
          status: "PENDING",
        },
        {
          userId,
          organizationId: orgId,
          periodStart: new Date("2026-02-01"),
          periodEnd: new Date("2026-02-28"),
          totalSeconds: 7200,
          billableSeconds: 7200,
          status: "APPROVED",
        },
      ],
    });

    const res = await request(app)
      .get("/submissions")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });
});

describe("DELETE /submissions/:id", () => {
  it("reopens a PENDING submission (sets entries back to DRAFT)", async () => {
    const entry = await prisma.timeTrackEntry.create({ data: makeEntry({ status: "SUBMITTED" }) });
    const sub = await prisma.timesheetSubmission.create({
      data: {
        userId,
        organizationId: orgId,
        periodStart: new Date("2026-01-01"),
        periodEnd: new Date("2026-01-31"),
        totalSeconds: 3600,
        billableSeconds: 3600,
        status: "PENDING",
        entries: { connect: { id: entry.id } },
      },
    });

    const res = await request(app)
      .delete(`/submissions/${sub.id}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(204);
    const reopened = await prisma.timeTrackEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(reopened.status).toBe("DRAFT");
    expect(await prisma.timesheetSubmission.findUnique({ where: { id: sub.id } })).toBeNull();
  });

  it("returns 409 when submission is already APPROVED", async () => {
    const sub = await prisma.timesheetSubmission.create({
      data: {
        userId,
        organizationId: orgId,
        periodStart: new Date("2026-01-01"),
        periodEnd: new Date("2026-01-31"),
        totalSeconds: 0,
        billableSeconds: 0,
        status: "APPROVED",
      },
    });

    const res = await request(app)
      .delete(`/submissions/${sub.id}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(409);
  });
});
