import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { cleanAll } from "../test/setup.js";

const app = createApp();

let authToken: string;
let userId: string;
let agentInstanceId: string;

beforeEach(async () => {
  await cleanAll();

  const reg = await request(app).post("/auth/register").send({
    email: "lawyer@firma.com",
    password: "senha1234",
    name: "Ana Silva",
    organizationName: "Firma Teste",
  });
  authToken = reg.body.accessToken;
  userId = reg.body.user.id;

  const instance = await prisma.agentInstance.create({
    data: {
      userId,
      platform: "win32",
      osVersion: "11",
      agentVersion: "1.0.0",
      hostname: "test-machine",
    },
  });
  agentInstanceId = instance.id;
});

function makeEvent(overrides: Record<string, unknown> = {}) {
  return {
    idempotencyKey: crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
    matterId: null,
    durationSeconds: 30,
    processName: "WINWORD.EXE",
    hadInput: true,
    isIdle: false,
    isPausedByUser: false,
    powerState: "awake",
    ...overrides,
  };
}

describe("POST /events/batch", () => {
  it("persists events and returns accepted count", async () => {
    const res = await request(app)
      .post("/events/batch")
      .set("Authorization", `Bearer ${authToken}`)
      .send({
        agentInstanceId,
        agentVersion: "1.0.0",
        events: [makeEvent(), makeEvent()],
      });

    expect(res.status).toBe(200);
    expect(res.body.accepted).toBe(2);
    expect(await prisma.timeTrackEvent.count()).toBe(2);
  });

  it("silently deduplicates events by idempotencyKey", async () => {
    const event = makeEvent();

    await request(app)
      .post("/events/batch")
      .set("Authorization", `Bearer ${authToken}`)
      .send({ agentInstanceId, agentVersion: "1.0.0", events: [event] });

    const res = await request(app)
      .post("/events/batch")
      .set("Authorization", `Bearer ${authToken}`)
      .send({ agentInstanceId, agentVersion: "1.0.0", events: [event] });

    expect(res.status).toBe(200);
    expect(await prisma.timeTrackEvent.count()).toBe(1);
  });

  it("normalizes archived matterId to null (ADR-0005)", async () => {
    const orgId = (
      await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    ).organizationId;
    const client = await prisma.client.create({
      data: { organizationId: orgId, name: "Cliente X" },
    });
    const matter = await prisma.matter.create({
      data: { clientId: client.id, name: "Caso Y", archivedAt: new Date() },
    });

    const res = await request(app)
      .post("/events/batch")
      .set("Authorization", `Bearer ${authToken}`)
      .send({
        agentInstanceId,
        agentVersion: "1.0.0",
        events: [makeEvent({ matterId: matter.id })],
      });

    expect(res.status).toBe(200);
    const saved = await prisma.timeTrackEvent.findFirst();
    expect(saved?.matterId).toBeNull();
  });

  it("rejects unauthenticated request with 401", async () => {
    const res = await request(app)
      .post("/events/batch")
      .send({ agentInstanceId, agentVersion: "1.0.0", events: [makeEvent()] });

    expect(res.status).toBe(401);
  });

  it("rejects empty events array with 400", async () => {
    const res = await request(app)
      .post("/events/batch")
      .set("Authorization", `Bearer ${authToken}`)
      .send({ agentInstanceId, agentVersion: "1.0.0", events: [] });

    expect(res.status).toBe(400);
  });
});
