import { Router, type IRouter } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import { requireRole } from "../middleware/require-role.js";
import type { Request, Response } from "express";

const router = Router();
router.use(requireAuth);

// GET /org/activity-policy — used by desktop agent
router.get("/activity-policy", async (req: Request, res: Response): Promise<void> => {
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const policy = await prisma.agentPolicy.findUniqueOrThrow({ where: { organizationId } });
  res.json({
    idleThresholdSeconds: policy.idleThresholdSeconds,
    idleThresholdMin: policy.idleThresholdMin,
    requireInputInActiveWindow: policy.requireInputInActiveWindow,
    inputDensityEnabled: policy.inputDensityEnabled,
    inputDensityMinEventsPerMin: policy.inputDensityMinEventsPerMin,
  });
});

function globMatch(pattern: string, text: string): boolean {
  const re = new RegExp("^" + pattern.toLowerCase().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
  return re.test(text.toLowerCase());
}

// GET /org/matter-match?process=&title= — find best matching matter for agent auto-assign
router.get("/matter-match", async (req: Request, res: Response): Promise<void> => {
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const process = (req.query["process"] as string | undefined) ?? "";
  const title = (req.query["title"] as string | undefined) ?? "";

  const matters = await prisma.matter.findMany({
    where: { client: { organizationId }, active: true, NOT: { matchPatterns: { isEmpty: true } } },
    select: { id: true, matchPatterns: true },
  });

  for (const m of matters) {
    for (const pat of m.matchPatterns) {
      if ((process && globMatch(pat, process)) || (title && globMatch(pat, title))) {
        res.json({ matterId: m.id });
        return;
      }
    }
  }
  res.json({ matterId: null });
});

// GET /org/settings — full firm settings (FIRM_ADMIN)
router.get("/settings", requireRole("FIRM_ADMIN"), async (req: Request, res: Response): Promise<void> => {
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const policy = await prisma.agentPolicy.findUniqueOrThrow({ where: { organizationId } });
  res.json({
    idleThresholdSeconds: policy.idleThresholdSeconds,
    idleThresholdMin: policy.idleThresholdMin,
    requireInputInActiveWindow: policy.requireInputInActiveWindow,
    inputDensityEnabled: policy.inputDensityEnabled,
    inputDensityMinEventsPerMin: policy.inputDensityMinEventsPerMin,
    lawyersCanCreateMatters: policy.lawyersCanCreateMatters,
  });
});

const OrgSettingsSchema = z.object({
  idleThresholdSeconds: z.number().int().min(60).max(3600).optional(),
  idleThresholdMin: z.number().int().min(60).max(3600).optional(),
  requireInputInActiveWindow: z.boolean().optional(),
  inputDensityEnabled: z.boolean().optional(),
  inputDensityMinEventsPerMin: z.number().int().min(1).max(60).optional(),
  lawyersCanCreateMatters: z.boolean().optional(),
});

// PUT /org/settings — update firm settings (FIRM_ADMIN only)
router.put("/settings", requireRole("FIRM_ADMIN"), async (req: Request, res: Response): Promise<void> => {
  const parsed = OrgSettingsSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }

  const { organizationId } = (req as AuthenticatedRequest).auth;

  // Enforce floor: idleThresholdSeconds must not go below current/new idleThresholdMin
  if (parsed.data.idleThresholdSeconds !== undefined) {
    const current = await prisma.agentPolicy.findUniqueOrThrow({ where: { organizationId } });
    const floor = parsed.data.idleThresholdMin ?? current.idleThresholdMin;
    if (parsed.data.idleThresholdSeconds < floor) {
      res.status(400).json({ error: `idleThresholdSeconds cannot be below the idle floor (${floor}s)` });
      return;
    }
  }

  const data = Object.fromEntries(
    Object.entries(parsed.data).filter(([, v]) => v !== undefined)
  ) as Parameters<typeof prisma.agentPolicy.update>[0]["data"];
  const updated = await prisma.agentPolicy.update({
    where: { organizationId },
    data,
  });
  res.json({
    idleThresholdSeconds: updated.idleThresholdSeconds,
    idleThresholdMin: updated.idleThresholdMin,
    requireInputInActiveWindow: updated.requireInputInActiveWindow,
    inputDensityEnabled: updated.inputDensityEnabled,
    inputDensityMinEventsPerMin: updated.inputDensityMinEventsPerMin,
    lawyersCanCreateMatters: updated.lawyersCanCreateMatters,
  });
});

export const orgRouter: IRouter = router;
