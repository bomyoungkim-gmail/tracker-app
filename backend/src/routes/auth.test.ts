import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { cleanAll } from "../test/setup.js";

const app = createApp();

beforeEach(cleanAll);

describe("POST /auth/register", () => {
  it("creates a user and returns tokens", async () => {
    const res = await request(app).post("/auth/register").send({
      email: "lawyer@firma.com",
      password: "senha1234",
      name: "Ana Silva",
      organizationName: "Firma Teste",
    });

    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.user.email).toBe("lawyer@firma.com");
    expect(res.body.user.role).toBe("LAWYER");
    expect(res.body.user).not.toHaveProperty("passwordHash");
  });

  it("rejects duplicate email with 409", async () => {
    await request(app).post("/auth/register").send({
      email: "lawyer@firma.com",
      password: "senha1234",
      name: "Ana Silva",
    });

    const res = await request(app).post("/auth/register").send({
      email: "lawyer@firma.com",
      password: "outrasenha",
      name: "Outro Nome",
    });

    expect(res.status).toBe(409);
  });

  it("rejects short password with 400", async () => {
    const res = await request(app).post("/auth/register").send({
      email: "novo@firma.com",
      password: "curta",
      name: "Nome",
    });

    expect(res.status).toBe(400);
  });
});

describe("POST /auth/login", () => {
  beforeEach(async () => {
    await request(app).post("/auth/register").send({
      email: "lawyer@firma.com",
      password: "senha1234",
      name: "Ana Silva",
    });
  });

  it("returns tokens for valid credentials", async () => {
    const res = await request(app).post("/auth/login").send({
      email: "lawyer@firma.com",
      password: "senha1234",
    });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
  });

  it("rejects wrong password with 401", async () => {
    const res = await request(app).post("/auth/login").send({
      email: "lawyer@firma.com",
      password: "senhaerrada",
    });

    expect(res.status).toBe(401);
  });

  it("rejects unknown email with 401", async () => {
    const res = await request(app).post("/auth/login").send({
      email: "desconhecido@firma.com",
      password: "senha1234",
    });

    expect(res.status).toBe(401);
  });
});

describe("POST /auth/refresh", () => {
  it("rotates refresh token and returns new access token", async () => {
    const reg = await request(app).post("/auth/register").send({
      email: "lawyer@firma.com",
      password: "senha1234",
      name: "Ana Silva",
    });

    const res = await request(app).post("/auth/refresh").send({
      refreshToken: reg.body.refreshToken,
    });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.refreshToken).not.toBe(reg.body.refreshToken);
  });

  it("rejects invalid refresh token with 401", async () => {
    const res = await request(app).post("/auth/refresh").send({
      refreshToken: "token-invalido",
    });

    expect(res.status).toBe(401);
  });
});
