import { describe, it, expect } from "vitest";
import { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from "./tokens.js";

const secrets = {
  accessSecret: "test-access-secret-32-chars-min!!",
  refreshSecret: "test-refresh-secret-32-chars-min!",
};

const payload = {
  userId: "user-cuid-123",
  role: "LAWYER" as const,
  organizationId: "org-cuid-456",
  email: "test@firma.com",
  name: "Test User",
};

describe("signAccessToken / verifyAccessToken", () => {
  it("signed token is verifiable and contains the original payload", () => {
    const token = signAccessToken(payload, secrets.accessSecret, "15m");
    const result = verifyAccessToken(token, secrets.accessSecret);
    expect(result.userId).toBe(payload.userId);
    expect(result.role).toBe(payload.role);
    expect(result.organizationId).toBe(payload.organizationId);
  });

  it("token signed with one secret is rejected by another secret", () => {
    const token = signAccessToken(payload, secrets.accessSecret, "15m");
    expect(() => verifyAccessToken(token, "wrong-secret-32-chars-padding!!")).toThrow();
  });

  it("expired token is rejected", async () => {
    const token = signAccessToken(payload, secrets.accessSecret, "1ms");
    await new Promise((r) => setTimeout(r, 5));
    expect(() => verifyAccessToken(token, secrets.accessSecret)).toThrow();
  });
});

describe("signRefreshToken / verifyRefreshToken", () => {
  it("refresh token contains userId and a unique jti", () => {
    const t1 = signRefreshToken(payload.userId, secrets.refreshSecret, "30d");
    const t2 = signRefreshToken(payload.userId, secrets.refreshSecret, "30d");
    const r1 = verifyRefreshToken(t1, secrets.refreshSecret);
    const r2 = verifyRefreshToken(t2, secrets.refreshSecret);
    expect(r1.userId).toBe(payload.userId);
    expect(r1.jti).toBeTruthy();
    expect(r1.jti).not.toBe(r2.jti);
  });

  it("refresh token is rejected by access secret", () => {
    const token = signRefreshToken(payload.userId, secrets.refreshSecret, "30d");
    expect(() => verifyRefreshToken(token, secrets.accessSecret)).toThrow();
  });
});
