import express, { type Request, type Response } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { signAccessToken } from "../lib/tokens.js";
import { env } from "../lib/env.js";
import { requireAuth, type AuthenticatedRequest } from "./require-auth.js";
import { requireRole } from "./require-role.js";

function makeAccessToken(role: "LAWYER" | "MANAGER" | "FIRM_ADMIN"): string {
  return signAccessToken(
    {
      userId: "user-1",
      role,
      organizationId: "org-1",
      email: "user@firma.com",
      name: "User",
    },
    env.jwtAccessSecret,
    env.jwtAccessExpiresIn
  );
}

function createTestApp() {
  const app = express();

  app.get("/auth-only", requireAuth, (req: Request, res: Response) => {
    const auth = (req as AuthenticatedRequest).auth;
    res.json({ ok: true, userId: auth.userId, role: auth.role });
  });

  app.get("/manager-only", requireAuth, requireRole("MANAGER", "FIRM_ADMIN"), (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  return app;
}

describe("HTTP middleware path: requireAuth + requireRole", () => {
  it("returns 401 when authorization header is missing", async () => {
    const app = createTestApp();
    const res = await request(app).get("/auth-only");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Missing authorization header" });
  });

  it("returns 401 when token is invalid", async () => {
    const app = createTestApp();
    const res = await request(app)
      .get("/auth-only")
      .set("Authorization", "Bearer invalid.token.value");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Invalid or expired token" });
  });

  it("returns 403 when role is insufficient", async () => {
    const app = createTestApp();
    const lawyerToken = makeAccessToken("LAWYER");

    const res = await request(app)
      .get("/manager-only")
      .set("Authorization", `Bearer ${lawyerToken}`);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Insufficient permissions" });
  });

  it("returns 200 when role is allowed", async () => {
    const app = createTestApp();
    const managerToken = makeAccessToken("MANAGER");

    const res = await request(app)
      .get("/manager-only")
      .set("Authorization", `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});
