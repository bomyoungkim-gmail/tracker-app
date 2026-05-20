import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { cleanAll } from "../test/setup.js";

const app = createApp();
let token: string;

beforeEach(async () => {
  await cleanAll();
  const reg = await request(app).post("/auth/register").send({
    email: "lawyer@firma.com",
    password: "senha1234",
    name: "Ana",
    organizationName: "Firma",
  });
  token = reg.body.accessToken;
});

describe("POST /agent/instances", () => {
  it("creates an agent instance and returns its id", async () => {
    const res = await request(app)
      .post("/agent/instances")
      .set("Authorization", `Bearer ${token}`)
      .send({ platform: "win32", osVersion: "11", agentVersion: "1.0.0", hostname: "my-pc" });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeTruthy();
    expect(res.body.platform).toBe("win32");
  });

  it("rejects unauthenticated with 401", async () => {
    const res = await request(app).post("/agent/instances").send({ platform: "win32", osVersion: "11", agentVersion: "1.0.0" });
    expect(res.status).toBe(401);
  });
});
