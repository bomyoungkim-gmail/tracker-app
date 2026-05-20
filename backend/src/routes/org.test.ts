import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { cleanAll } from "../test/setup.js";

const app = createApp();

let token: string;
let adminToken: string;

beforeEach(async () => {
  await cleanAll();

  const reg = await request(app).post("/auth/register").send({
    email: "lawyer@firma.com",
    password: "senha1234",
    name: "Ana Silva",
    organizationName: "Firma Teste",
  });
  token = reg.body.accessToken;

  // Promote lawyer to FIRM_ADMIN for settings tests
  await prisma.user.update({
    where: { email: "lawyer@firma.com" },
    data: { role: "FIRM_ADMIN" },
  });
  const login = await request(app).post("/auth/login").send({
    email: "lawyer@firma.com",
    password: "senha1234",
  });
  adminToken = login.body.accessToken;
});

describe("GET /org/activity-policy", () => {
  it("returns the org activity policy with defaults", async () => {
    const res = await request(app)
      .get("/org/activity-policy")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.idleThresholdSeconds).toBe(300);
    expect(res.body.requireInputInActiveWindow).toBe(false);
    expect(res.body.inputDensityEnabled).toBe(false);
    expect(res.body.inputDensityMinEventsPerMin).toBe(3);
  });

  it("includes idleThresholdMin in activity policy", async () => {
    const res = await request(app)
      .get("/org/activity-policy")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("idleThresholdMin");
    expect(typeof res.body.idleThresholdMin).toBe("number");
  });

  it("rejects unauthenticated with 401", async () => {
    const res = await request(app).get("/org/activity-policy");
    expect(res.status).toBe(401);
  });
});

describe("GET /org/matter-match", () => {
  let matterId: string;

  beforeEach(async () => {
    const client = await prisma.client.create({
      data: { organizationId: (await prisma.user.findFirstOrThrow({ where: { email: "lawyer@firma.com" } })).organizationId, name: "Cliente" },
    });
    const matter = await prisma.matter.create({
      data: { clientId: client.id, name: "Processo Civil", matchPatterns: ["winword*", "*word*"] },
    });
    matterId = matter.id;
  });

  it("returns matching matter for a process name matching a glob pattern", async () => {
    const res = await request(app)
      .get("/org/matter-match?process=WINWORD.EXE")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.matterId).toBe(matterId);
  });

  it("returns null when no pattern matches", async () => {
    const res = await request(app)
      .get("/org/matter-match?process=spotify.exe")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.matterId).toBeNull();
  });

  it("does not match inactive matters", async () => {
    await prisma.matter.update({ where: { id: matterId }, data: { active: false } });

    const res = await request(app)
      .get("/org/matter-match?process=WINWORD.EXE")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.matterId).toBeNull();
  });
});

describe("PUT /org/settings — idle threshold floor", () => {
  it("rejects idleThresholdSeconds below 60", async () => {
    const res = await request(app)
      .put("/org/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ idleThresholdSeconds: 30 });

    expect(res.status).toBe(400);
  });

  it("rejects idleThresholdMin below 60", async () => {
    const res = await request(app)
      .put("/org/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ idleThresholdMin: 30 });

    expect(res.status).toBe(400);
  });

  it("rejects idleThresholdSeconds below idleThresholdMin", async () => {
    // First set the floor to 300s
    await request(app)
      .put("/org/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ idleThresholdMin: 300 });

    // Then try to set threshold below the floor
    const res = await request(app)
      .put("/org/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ idleThresholdSeconds: 120 });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/floor/i);
  });

  it("accepts idleThresholdSeconds at or above idleThresholdMin", async () => {
    const res = await request(app)
      .put("/org/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ idleThresholdSeconds: 600, idleThresholdMin: 300 });

    expect(res.status).toBe(200);
    expect(res.body.idleThresholdSeconds).toBe(600);
    expect(res.body.idleThresholdMin).toBe(300);
  });
});
