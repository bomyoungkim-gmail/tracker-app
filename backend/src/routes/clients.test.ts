import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { cleanAll } from "../test/setup.js";

const app = createApp();

let token: string;
let orgId: string;

beforeEach(async () => {
  await cleanAll();

  const reg = await request(app).post("/auth/register").send({
    email: "lawyer@firma.com",
    password: "senha1234",
    name: "Ana Silva",
    organizationName: "Firma Teste",
  });
  token = reg.body.accessToken;
  orgId = reg.body.user.organizationId;
});

describe("POST /clients", () => {
  it("creates a client and returns 201", async () => {
    const res = await request(app)
      .post("/clients")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Cliente ABC" });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe("Cliente ABC");
    expect(res.body.organizationId).toBe(orgId);
    expect(res.body.active).toBe(true);
  });

  it("rejects unauthenticated with 401", async () => {
    const res = await request(app).post("/clients").send({ name: "X" });
    expect(res.status).toBe(401);
  });

  it("rejects blank name with 400", async () => {
    const res = await request(app)
      .post("/clients")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "" });
    expect(res.status).toBe(400);
  });
});

describe("GET /clients", () => {
  it("returns only clients from the authenticated user's org", async () => {
    await prisma.client.create({ data: { organizationId: orgId, name: "Cliente 1" } });
    await prisma.client.create({ data: { organizationId: orgId, name: "Cliente 2" } });

    // Another org's client — must not appear
    const otherOrg = await prisma.organization.create({ data: { name: "Outra Firma" } });
    await prisma.client.create({ data: { organizationId: otherOrg.id, name: "Cliente Externo" } });

    const res = await request(app)
      .get("/clients")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body.map((c: { name: string }) => c.name)).toContain("Cliente 1");
  });
});

describe("POST /clients/:id/matters", () => {
  it("creates a matter under the client and returns 201", async () => {
    const client = await prisma.client.create({
      data: { organizationId: orgId, name: "Cliente ABC" },
    });

    const res = await request(app)
      .post(`/clients/${client.id}/matters`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Processo 001", matchPatterns: ["*processo*"] });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe("Processo 001");
    expect(res.body.clientId).toBe(client.id);
    expect(res.body.active).toBe(true);
  });

  it("returns 404 for client in another org", async () => {
    const otherOrg = await prisma.organization.create({ data: { name: "Outra" } });
    const otherClient = await prisma.client.create({
      data: { organizationId: otherOrg.id, name: "Externo" },
    });

    const res = await request(app)
      .post(`/clients/${otherClient.id}/matters`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Processo X" });

    expect(res.status).toBe(404);
  });
});

describe("GET /clients/:id/matters", () => {
  it("returns only active matters for the client", async () => {
    const client = await prisma.client.create({
      data: { organizationId: orgId, name: "Cliente ABC" },
    });
    await prisma.matter.create({ data: { clientId: client.id, name: "Ativo" } });
    await prisma.matter.create({
      data: { clientId: client.id, name: "Arquivado", archivedAt: new Date() },
    });

    const res = await request(app)
      .get(`/clients/${client.id}/matters`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].name).toBe("Ativo");
  });
});

describe("DELETE /matters/:id", () => {
  it("soft-archives the matter (sets archivedAt)", async () => {
    const client = await prisma.client.create({
      data: { organizationId: orgId, name: "Cliente ABC" },
    });
    const matter = await prisma.matter.create({
      data: { clientId: client.id, name: "Processo" },
    });

    const res = await request(app)
      .delete(`/matters/${matter.id}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    const updated = await prisma.matter.findUniqueOrThrow({ where: { id: matter.id } });
    expect(updated.archivedAt).not.toBeNull();
  });

  it("returns 404 for matter in another org", async () => {
    const otherOrg = await prisma.organization.create({ data: { name: "Outra" } });
    const otherClient = await prisma.client.create({
      data: { organizationId: otherOrg.id, name: "Externo" },
    });
    const matter = await prisma.matter.create({
      data: { clientId: otherClient.id, name: "Processo X" },
    });

    const res = await request(app)
      .delete(`/matters/${matter.id}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});

describe("GET /matters/recently-archived", () => {
  it("returns matters archived after the since parameter", async () => {
    const client = await prisma.client.create({
      data: { organizationId: orgId, name: "Cliente ABC" },
    });
    const cutoff = new Date(Date.now() - 60_000); // 1 min ago

    await prisma.matter.create({
      data: { clientId: client.id, name: "Recente", archivedAt: new Date() },
    });
    await prisma.matter.create({
      data: {
        clientId: client.id,
        name: "Antigo",
        archivedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      },
    });

    const res = await request(app)
      .get(`/matters/recently-archived?since=${cutoff.toISOString()}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].name).toBe("Recente");
  });
});
