import { Router, type IRouter } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import type { Request, Response } from "express";

const router = Router();

router.use(requireAuth);

const ClientSchema = z.object({ name: z.string().min(1) });

const MatterSchema = z.object({
  name: z.string().min(1),
  matchPatterns: z.array(z.string()).optional().default([]),
  defaultBillable: z.boolean().optional().default(true),
  hourlyRate: z.number().positive().optional(),
});

// POST /clients
router.post("/", async (req: Request, res: Response): Promise<void> => {
  const parsed = ClientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const client = await prisma.client.create({
    data: { organizationId, name: parsed.data.name },
  });
  res.status(201).json(client);
});

// GET /clients
router.get("/", async (req: Request, res: Response): Promise<void> => {
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const clients = await prisma.client.findMany({
    where: { organizationId, active: true },
    orderBy: { name: "asc" },
  });
  res.json(clients);
});

// POST /clients/:id/matters
router.post("/:id/matters", async (req: Request, res: Response): Promise<void> => {
  const parsed = MatterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { organizationId, role } = (req as AuthenticatedRequest).auth;

  // Check firm-wide toggle
  if (role === "LAWYER") {
    const policy = await prisma.agentPolicy.findUnique({ where: { organizationId } });
    if (policy && !policy.lawyersCanCreateMatters) {
      res.status(403).json({ error: "Criação de matters bloqueada pela firma" });
      return;
    }
  }

  const client = await prisma.client.findFirst({
    where: { id: req.params["id"]!, organizationId },
  });
  if (!client) {
    res.status(404).json({ error: "Client not found" });
    return;
  }
  const { name, matchPatterns, defaultBillable, hourlyRate } = parsed.data;
  const matter = await prisma.matter.create({
    data: {
      clientId: client.id,
      name,
      matchPatterns,
      defaultBillable,
      ...(hourlyRate !== undefined && { hourlyRate: String(hourlyRate) }),
    },
  });
  res.status(201).json(matter);
});

// GET /clients/:id/matters
router.get("/:id/matters", async (req: Request, res: Response): Promise<void> => {
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const client = await prisma.client.findFirst({
    where: { id: req.params["id"]!, organizationId },
  });
  if (!client) {
    res.status(404).json({ error: "Client not found" });
    return;
  }
  const matters = await prisma.matter.findMany({
    where: { clientId: client.id, archivedAt: null },
    orderBy: { name: "asc" },
  });
  res.json(matters);
});

export const clientsRouter: IRouter = router;
