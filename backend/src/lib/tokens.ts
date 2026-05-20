import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import type { UserRole } from "@prisma/client";

export interface AccessTokenPayload {
  userId: string;
  role: UserRole;
  organizationId: string;
  email: string;
  name: string;
}

export interface RefreshTokenPayload {
  userId: string;
  jti: string;
}

export function signAccessToken(
  payload: AccessTokenPayload,
  secret: string,
  expiresIn: string
): string {
  return jwt.sign(payload, secret, { expiresIn } as jwt.SignOptions);
}

export function verifyAccessToken(token: string, secret: string): AccessTokenPayload {
  const decoded = jwt.verify(token, secret) as AccessTokenPayload;
  return {
    userId: decoded.userId,
    role: decoded.role,
    organizationId: decoded.organizationId,
    email: decoded.email ?? "",
    name: decoded.name ?? "",
  };
}

export function signRefreshToken(
  userId: string,
  secret: string,
  expiresIn: string
): string {
  return jwt.sign({ userId, jti: randomUUID() }, secret, { expiresIn } as jwt.SignOptions);
}

export function verifyRefreshToken(token: string, secret: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, secret) as RefreshTokenPayload;
  return {
    userId: decoded.userId,
    jti: decoded.jti,
  };
}
