import { Router, type IRouter } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import type { Request, Response } from "express";

const router = Router();
router.use(requireAuth);

// GET /account/data-export — full JSON export of user's tracking data (LGPD art. 18 II)
router.get("/data-export", async (req: Request, res: Response): Promise<void> => {
  const { userId } = (req as AuthenticatedRequest).auth;

  const [user, entries, submissions] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    }),
    prisma.timeTrackEntry.findMany({
      where: { userId },
      include: { matter: { include: { client: true } } },
      orderBy: { startedAt: "desc" },
    }),
    prisma.timesheetSubmission.findMany({
      where: { userId },
      orderBy: { submittedAt: "desc" },
    }),
  ]);

  res.setHeader("Content-Disposition", `attachment; filename="meus-dados-${userId}.json"`);
  res.json({ user, entries, submissions, exportedAt: new Date() });
});

// DELETE /account/data — purge all tracking data (LGPD art. 18 VI)
// Preserva submissions (auditoria fiscal) — apaga apenas events, sessions e entries DRAFT/REJECTED
router.delete("/data", async (req: Request, res: Response): Promise<void> => {
  const { userId } = (req as AuthenticatedRequest).auth;

  await prisma.$transaction([
    // Desvincula entries das submissions antes de apagar
    prisma.timeTrackEntry.deleteMany({
      where: { userId, status: { in: ["DRAFT", "REJECTED"] } },
    }),
    // Apaga todas as sessions (não têm dado fiscal)
    prisma.timeTrackSession.deleteMany({ where: { userId } }),
    // Apaga todos os eventos brutos
    prisma.timeTrackEvent.deleteMany({ where: { userId } }),
  ]);

  res.json({ deleted: true, note: "Submissions aprovadas mantidas por obrigação legal (5 anos)" });
});

export const accountRouter: IRouter = router;
