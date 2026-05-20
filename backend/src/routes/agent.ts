import { Router, type IRouter } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import type { Request, Response } from "express";

const router = Router();

const RegisterInstanceSchema = z.object({
  platform: z.string().min(1),
  osVersion: z.string().min(1),
  agentVersion: z.string().min(1),
  hostname: z.string().optional(),
});

router.post("/instances", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const parsed = RegisterInstanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { userId } = (req as AuthenticatedRequest).auth;
  const instance = await prisma.agentInstance.create({
    data: { userId, ...parsed.data, hostname: parsed.data.hostname ?? null },
  });
  res.status(201).json(instance);
});

export const agentRouter: IRouter = router;
