import { Router, type IRouter } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { env } from "../lib/env.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../lib/tokens.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import type { Request, Response } from "express";

const router = Router();

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
  organizationName: z.string().min(1).optional(),
  organizationId: z.string().cuid().optional(),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

const RefreshSchema = z.object({
  refreshToken: z.string(),
});

router.post("/register", async (req: Request, res: Response): Promise<void> => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { email, password, name, organizationName, organizationId } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.$transaction(async (tx) => {
    let orgId = organizationId;

    if (!orgId) {
      const org = await tx.organization.create({
        data: { name: organizationName ?? name },
      });
      orgId = org.id;

      await tx.agentPolicy.create({ data: { organizationId: org.id } });
    }

    return tx.user.create({
      data: { email, passwordHash, name, organizationId: orgId, role: "LAWYER" },
      select: { id: true, email: true, name: true, role: true, organizationId: true },
    });
  });

  const accessToken = signAccessToken(
    { userId: user.id, role: user.role, organizationId: user.organizationId, email: user.email, name: user.name },
    env.jwtAccessSecret,
    env.jwtAccessExpiresIn
  );
  const refreshToken = signRefreshToken(user.id, env.jwtRefreshSecret, env.jwtRefreshExpiresIn);
  const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.create({ data: { userId: user.id, tokenHash: refreshTokenHash, expiresAt } });

  res.status(201).json({ accessToken, refreshToken, user });
});

router.post("/login", async (req: Request, res: Response): Promise<void> => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const accessToken = signAccessToken(
    { userId: user.id, role: user.role, organizationId: user.organizationId, email: user.email, name: user.name },
    env.jwtAccessSecret,
    env.jwtAccessExpiresIn
  );
  const refreshToken = signRefreshToken(user.id, env.jwtRefreshSecret, env.jwtRefreshExpiresIn);
  const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.create({ data: { userId: user.id, tokenHash: refreshTokenHash, expiresAt } });

  res.json({ accessToken, refreshToken, user: { id: user.id, email: user.email, name: user.name, role: user.role, organizationId: user.organizationId } });
});

router.post("/refresh", async (req: Request, res: Response): Promise<void> => {
  const parsed = RefreshSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  let payload: ReturnType<typeof verifyRefreshToken>;
  try {
    payload = verifyRefreshToken(parsed.data.refreshToken, env.jwtRefreshSecret);
  } catch {
    res.status(401).json({ error: "Invalid refresh token" });
    return;
  }

  const tokens = await prisma.refreshToken.findMany({
    where: { userId: payload.userId, expiresAt: { gt: new Date() } },
  });

  const matched = await Promise.all(
    tokens.map(async (t) => ({
      token: t,
      ok: await bcrypt.compare(parsed.data.refreshToken, t.tokenHash),
    }))
  ).then((results) => results.find((r) => r.ok));

  if (!matched) {
    res.status(401).json({ error: "Refresh token not found or expired" });
    return;
  }

  await prisma.refreshToken.delete({ where: { id: matched.token.id } });

  const user = await prisma.user.findUniqueOrThrow({ where: { id: payload.userId } });
  const newAccessToken = signAccessToken(
    { userId: user.id, role: user.role, organizationId: user.organizationId, email: user.email, name: user.name },
    env.jwtAccessSecret,
    env.jwtAccessExpiresIn
  );
  const newRefreshToken = signRefreshToken(user.id, env.jwtRefreshSecret, env.jwtRefreshExpiresIn);
  const newHash = await bcrypt.hash(newRefreshToken, 10);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.create({ data: { userId: user.id, tokenHash: newHash, expiresAt } });

  res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
});

router.post("/logout", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const auth = (req as AuthenticatedRequest).auth;
  await prisma.refreshToken.deleteMany({ where: { userId: auth.userId } });
  res.status(204).send();
});

export const authRouter: IRouter = router;
