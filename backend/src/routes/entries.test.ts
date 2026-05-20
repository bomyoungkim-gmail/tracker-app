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

function makeEntry(opts: {
  userId?: string;
  matterId?: string | null;
  startedAt?: Date;
  endedAt?: Date;
}) {
  const start = opts.startedAt ?? new Date("2026-01-15T09:00:00Z");
  const end = opts.endedAt ?? new Date("2026-01-15T10:00:00Z");
  return {
    userId: opts.userId ?? userId,
    matterId: opts.matterId !== undefined ? opts.matterId : matterId,
    sessionIds: [],
    startedAt: start,
    endedAt: end,
    billableSeconds: 3600,
    status: "DRAFT" as const,
  };
}

describe("GET /entries", () => {
  it("returns entries for the authenticated user within the period", async () => {
    await prisma.timeTrackEntry.createMany({
      data: [
        makeEntry({ startedAt: new Date("2026-01-15T09:00:00Z"), endedAt: new Date("2026-01-15T10:00:00Z") }),
        makeEntry({ startedAt: new Date("2026-01-20T09:00:00Z"), endedAt: new Date("2026-01-20T10:00:00Z") }),
        makeEntry({ startedAt: new Date("2026-02-01T09:00:00Z"), endedAt: new Date("2026-02-01T10:00:00Z") }),
      ],
    });

    const res = await request(app)
      .get("/entries?from=2026-01-01&to=2026-01-31")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  it("does not return entries from another user", async () => {
    const otherOrg = await prisma.organization.create({ data: { name: "Outra" } });
    const otherUser = await prisma.user.create({
      data: { organizationId: otherOrg.id, email: "outro@firma.com", passwordHash: "h", name: "Outro", role: "LAWYER" },
    });
    await prisma.timeTrackEntry.create({ data: makeEntry({ userId: otherUser.id }) });

    const res = await request(app)
      .get("/entries?from=2026-01-01&to=2026-01-31")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });

  it("rejects unauthenticated with 401", async () => {
    const res = await request(app).get("/entries?from=2026-01-01&to=2026-01-31");
    expect(res.status).toBe(401);
  });
});

describe("GET /entries/uncategorized", () => {
  it("returns entries with null matterId", async () => {
    await prisma.timeTrackEntry.createMany({
      data: [
        makeEntry({ matterId: null }),
        makeEntry({ matterId: matterId }),
      ],
    });

    const res = await request(app)
      .get("/entries/uncategorized")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].matterId).toBeNull();
  });
});

describe("PUT /entries/:id", () => {
  it("updates description and isBillable", async () => {
    const entry = await prisma.timeTrackEntry.create({ data: makeEntry({}) });

    const res = await request(app)
      .put(`/entries/${entry.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ description: "Audiência", isBillable: false });

    expect(res.status).toBe(200);
    expect(res.body.description).toBe("Audiência");
    expect(res.body.isBillable).toBe(false);
  });

  it("updates the matter", async () => {
    const client2 = await prisma.client.create({ data: { organizationId: orgId, name: "C2" } });
    const matter2 = await prisma.matter.create({ data: { clientId: client2.id, name: "Caso 2" } });
    const entry = await prisma.timeTrackEntry.create({ data: makeEntry({}) });

    const res = await request(app)
      .put(`/entries/${entry.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ matterId: matter2.id });

    expect(res.status).toBe(200);
    expect(res.body.matterId).toBe(matter2.id);
  });

  it("returns 404 for another user's entry", async () => {
    const otherOrg = await prisma.organization.create({ data: { name: "Outra" } });
    const otherUser = await prisma.user.create({
      data: { organizationId: otherOrg.id, email: "outro@firma.com", passwordHash: "h", name: "Outro", role: "LAWYER" },
    });
    const entry = await prisma.timeTrackEntry.create({ data: makeEntry({ userId: otherUser.id }) });

    const res = await request(app)
      .put(`/entries/${entry.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ description: "hack" });

    expect(res.status).toBe(404);
  });

  it("rejects editing a submitted entry with 409", async () => {
    const entry = await prisma.timeTrackEntry.create({
      data: { ...makeEntry({}), status: "SUBMITTED" },
    });

    const res = await request(app)
      .put(`/entries/${entry.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ description: "tentativa" });

    expect(res.status).toBe(409);
  });
});

describe("POST /entries/merge", () => {
  it("merges two entries into one spanning both periods", async () => {
    const e1 = await prisma.timeTrackEntry.create({
      data: makeEntry({ startedAt: new Date("2026-01-15T09:00:00Z"), endedAt: new Date("2026-01-15T10:00:00Z") }),
    });
    const e2 = await prisma.timeTrackEntry.create({
      data: makeEntry({ startedAt: new Date("2026-01-15T10:30:00Z"), endedAt: new Date("2026-01-15T11:30:00Z") }),
    });

    const res = await request(app)
      .post("/entries/merge")
      .set("Authorization", `Bearer ${token}`)
      .send({ entryIds: [e1.id, e2.id] });

    expect(res.status).toBe(200);
    expect(res.body.startedAt).toBe("2026-01-15T09:00:00.000Z");
    expect(res.body.endedAt).toBe("2026-01-15T11:30:00.000Z");
    expect(res.body.billableSeconds).toBe(7200);

    const remaining = await prisma.timeTrackEntry.count({ where: { id: { in: [e1.id, e2.id] } } });
    expect(remaining).toBe(0);
  });

  it("rejects merge with fewer than 2 entries", async () => {
    const e1 = await prisma.timeTrackEntry.create({ data: makeEntry({}) });

    const res = await request(app)
      .post("/entries/merge")
      .set("Authorization", `Bearer ${token}`)
      .send({ entryIds: [e1.id] });

    expect(res.status).toBe(400);
  });

  it("rejects merge if any entry is not DRAFT", async () => {
    const e1 = await prisma.timeTrackEntry.create({ data: makeEntry({}) });
    const e2 = await prisma.timeTrackEntry.create({ data: { ...makeEntry({}), status: "SUBMITTED" } });

    const res = await request(app)
      .post("/entries/merge")
      .set("Authorization", `Bearer ${token}`)
      .send({ entryIds: [e1.id, e2.id] });

    expect(res.status).toBe(409);
  });

  it("rejects merge of another user's entries", async () => {
    const otherOrg = await prisma.organization.create({ data: { name: "Outra" } });
    const otherUser = await prisma.user.create({
      data: { organizationId: otherOrg.id, email: "outro2@firma.com", passwordHash: "h", name: "Outro", role: "LAWYER" },
    });
    const e1 = await prisma.timeTrackEntry.create({ data: makeEntry({ userId: otherUser.id }) });
    const e2 = await prisma.timeTrackEntry.create({ data: makeEntry({ userId: otherUser.id }) });

    const res = await request(app)
      .post("/entries/merge")
      .set("Authorization", `Bearer ${token}`)
      .send({ entryIds: [e1.id, e2.id] });

    expect(res.status).toBe(404);
  });
});

describe("POST /entries/:id/split", () => {
  it("splits entry into two at given offset", async () => {
    const entry = await prisma.timeTrackEntry.create({
      data: makeEntry({
        startedAt: new Date("2026-01-15T09:00:00Z"),
        endedAt: new Date("2026-01-15T11:00:00Z"),
      }),
    });

    const res = await request(app)
      .post(`/entries/${entry.id}/split`)
      .set("Authorization", `Bearer ${token}`)
      .send({ splitAtSeconds: 3600 });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].endedAt).toBe("2026-01-15T10:00:00.000Z");
    expect(res.body[1].startedAt).toBe("2026-01-15T10:00:00.000Z");
    expect(res.body[0].billableSeconds + res.body[1].billableSeconds).toBe(entry.billableSeconds);

    const original = await prisma.timeTrackEntry.findUnique({ where: { id: entry.id } });
    expect(original).toBeNull();
  });

  it("rejects split with offset out of range", async () => {
    const entry = await prisma.timeTrackEntry.create({
      data: makeEntry({
        startedAt: new Date("2026-01-15T09:00:00Z"),
        endedAt: new Date("2026-01-15T11:00:00Z"),
      }),
    });

    const res = await request(app)
      .post(`/entries/${entry.id}/split`)
      .set("Authorization", `Bearer ${token}`)
      .send({ splitAtSeconds: 9999 });

    expect(res.status).toBe(400);
  });

  it("rejects split of a submitted entry", async () => {
    const entry = await prisma.timeTrackEntry.create({
      data: { ...makeEntry({}), status: "SUBMITTED" },
    });

    const res = await request(app)
      .post(`/entries/${entry.id}/split`)
      .set("Authorization", `Bearer ${token}`)
      .send({ splitAtSeconds: 1800 });

    expect(res.status).toBe(409);
  });
});

describe("PATCH /entries/bulk-billable", () => {
  it("marks all DRAFT entries on a date as non-billable", async () => {
    await prisma.timeTrackEntry.createMany({
      data: [
        makeEntry({ startedAt: new Date("2026-01-15T09:00:00Z"), endedAt: new Date("2026-01-15T10:00:00Z") }),
        makeEntry({ startedAt: new Date("2026-01-15T11:00:00Z"), endedAt: new Date("2026-01-15T12:00:00Z") }),
        makeEntry({ startedAt: new Date("2026-01-16T09:00:00Z"), endedAt: new Date("2026-01-16T10:00:00Z") }),
      ],
    });

    const res = await request(app)
      .patch("/entries/bulk-billable")
      .set("Authorization", `Bearer ${token}`)
      .send({ date: "2026-01-15", isBillable: false });

    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(2);

    const entries = await prisma.timeTrackEntry.findMany({ where: { userId, startedAt: { gte: new Date("2026-01-15"), lt: new Date("2026-01-16") } } });
    expect(entries.every(e => !e.isBillable)).toBe(true);
  });

  it("skips non-DRAFT entries", async () => {
    await prisma.timeTrackEntry.create({ data: { ...makeEntry({}), status: "SUBMITTED", isBillable: true } });

    const res = await request(app)
      .patch("/entries/bulk-billable")
      .set("Authorization", `Bearer ${token}`)
      .send({ date: "2026-01-15", isBillable: false });

    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(0);
  });

  it("does not affect entries from other users", async () => {
    const otherOrg = await prisma.organization.create({ data: { name: "Outra" } });
    const otherUser = await prisma.user.create({
      data: { organizationId: otherOrg.id, email: "outro3@firma.com", passwordHash: "h", name: "Outro", role: "LAWYER" },
    });
    await prisma.timeTrackEntry.create({ data: makeEntry({ userId: otherUser.id }) });

    const res = await request(app)
      .patch("/entries/bulk-billable")
      .set("Authorization", `Bearer ${token}`)
      .send({ date: "2026-01-15", isBillable: false });

    expect(res.status).toBe(200);
    const other = await prisma.timeTrackEntry.findFirst({ where: { userId: otherUser.id } });
    expect(other?.isBillable).toBe(true);
  });
});
