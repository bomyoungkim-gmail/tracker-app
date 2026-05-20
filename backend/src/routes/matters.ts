import { Router, type IRouter } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import type { Request, Response } from "express";

const router = Router();

router.use(requireAuth);

// GET /matters/recently-archived?since=<ISO date>
router.get("/recently-archived", async (req: Request, res: Response): Promise<void> => {
  const since = req.query["since"] ? new Date(req.query["since"] as string) : new Date(Date.now() - 24 * 60 * 60 * 1000);
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const matters = await prisma.matter.findMany({
    where: {
      archivedAt: { gte: since },
      client: { organizationId },
    },
    select: { id: true, name: true, archivedAt: true },
    orderBy: { archivedAt: "desc" },
  });
  res.json(matters);
});

// DELETE /matters/:id — soft archive
router.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const matter = await prisma.matter.findFirst({
    where: { id: req.params["id"]!, client: { organizationId } },
  });
  if (!matter) {
    res.status(404).json({ error: "Matter not found" });
    return;
  }
  const updated = await prisma.matter.update({
    where: { id: matter.id },
    data: { archivedAt: new Date(), active: false },
  });
  res.json(updated);
});

// PUT /matters/:id
router.put("/:id", async (req: Request, res: Response): Promise<void> => {
  const UpdateSchema = z.object({
    name: z.string().min(1).optional(),
    matchPatterns: z.array(z.string()).optional(),
    defaultBillable: z.boolean().optional(),
    hourlyRate: z.number().positive().nullable().optional(),
  });
  const parsed = UpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const matter = await prisma.matter.findFirst({
    where: { id: req.params["id"]!, client: { organizationId } },
  });
  if (!matter) {
    res.status(404).json({ error: "Matter not found" });
    return;
  }
  const { hourlyRate, name, matchPatterns, defaultBillable } = parsed.data;
  const updated = await prisma.matter.update({
    where: { id: matter.id },
    data: {
      ...(name !== undefined && { name }),
      ...(matchPatterns !== undefined && { matchPatterns }),
      ...(defaultBillable !== undefined && { defaultBillable }),
      ...(hourlyRate !== undefined && { hourlyRate: hourlyRate !== null ? String(hourlyRate) : null }),
    },
  });
  res.json(updated);
});

export const mattersRouter: IRouter = router;
