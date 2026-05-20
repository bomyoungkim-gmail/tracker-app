import type { Request, Response, NextFunction } from "express";
import { verifyAccessToken, type AccessTokenPayload } from "../lib/tokens.js";
import { env } from "../lib/env.js";

export interface AuthenticatedRequest extends Request {
  auth: AccessTokenPayload;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing authorization header" });
    return;
  }
  const token = header.slice(7);
  try {
    (req as AuthenticatedRequest).auth = verifyAccessToken(token, env.jwtAccessSecret);
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}
