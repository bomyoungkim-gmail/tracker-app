import { Router, type IRouter } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import { requireRole } from "../middleware/require-role.js";
import type { Request, Response } from "express";

const router = Router();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
router.use(requireAuth as any, requireRole("MANAGER", "FIRM_ADMIN") as any);

const CreateTeamSchema = z.object({ name: z.string().min(1) });
const AddMemberSchema = z.object({ userId: z.string().cuid() });

// GET /settings/teams
router.get("/", async (req: Request, res: Response): Promise<void> => {
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const teams = await prisma.team.findMany({
    where: { organizationId },
    include: {
      manager: { select: { id: true, name: true, email: true } },
      members: { include: { user: { select: { id: true, name: true, email: true, role: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });
  res.json(teams);
});

// POST /settings/teams
router.post("/", async (req: Request, res: Response): Promise<void> => {
  const parsed = CreateTeamSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }
  const { userId, organizationId } = (req as AuthenticatedRequest).auth;
  const team = await prisma.team.create({
    data: { name: parsed.data.name, managerId: userId, organizationId },
    include: {
      manager: { select: { id: true, name: true, email: true } },
      members: { include: { user: { select: { id: true, name: true, email: true, role: true } } } },
    },
  });
  res.status(201).json(team);
});

// POST /settings/teams/:id/members
router.post("/:id/members", async (req: Request, res: Response): Promise<void> => {
  const parsed = AddMemberSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }
  const { organizationId } = (req as AuthenticatedRequest).auth;

  const teamId = req.params["id"]!;
  const team = await prisma.team.findFirst({ where: { id: teamId, organizationId } });
  if (!team) { res.status(404).json({ error: "Team not found" }); return; }

  const user = await prisma.user.findFirst({ where: { id: parsed.data.userId, organizationId } });
  if (!user) { res.status(404).json({ error: "User not found in organization" }); return; }

  await prisma.teamMember.upsert({
    where: { userId: parsed.data.userId },
    update: { teamId: team.id },
    create: { userId: parsed.data.userId, teamId: team.id },
  });
  res.status(201).json({ ok: true });
});

// DELETE /settings/teams/:id/members/:userId
router.delete("/:id/members/:userId", async (req: Request, res: Response): Promise<void> => {
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const delTeamId = req.params["id"]!;
  const delUserId = req.params["userId"]!;
  const team = await prisma.team.findFirst({ where: { id: delTeamId, organizationId } });
  if (!team) { res.status(404).json({ error: "Team not found" }); return; }
  await prisma.teamMember.deleteMany({ where: { userId: delUserId, teamId: team.id } });
  res.status(204).send();
});

// GET /settings/teams/users — lawyers & managers in the org (to assign to teams)
router.get("/users", async (req: Request, res: Response): Promise<void> => {
  const { organizationId } = (req as AuthenticatedRequest).auth;
  const users = await prisma.user.findMany({
    where: { organizationId, role: { in: ["LAWYER", "MANAGER"] } },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });
  res.json(users);
});

export const teamsRouter: IRouter = router;
