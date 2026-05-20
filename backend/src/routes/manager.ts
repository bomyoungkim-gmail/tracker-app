import { Router, type IRouter } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import { requireRole } from "../middleware/require-role.js";
import { auditLog } from "../middleware/audit-log.js";
import type { Request, Response } from "express";

const router = Router();

router.use(requireAuth, requireRole("MANAGER", "FIRM_ADMIN"));

async function getTeamMemberIds(managerId: string): Promise<string[]> {
  const team = await prisma.team.findUnique({
    where: { managerId },
    include: { members: { select: { userId: true } } },
  });
  return team?.members.map((m) => m.userId) ?? [];
}

// GET /manager/team — team members with KPI summary
router.get("/team", async (req: Request, res: Response): Promise<void> => {
  const { userId: managerId } = (req as AuthenticatedRequest).auth;
  const memberIds = await getTeamMemberIds(managerId);

  const [users, pendingSubs, weekStart] = await (async () => {
    const start = new Date();
    start.setDate(start.getDate() - start.getDay()); // Sunday
    start.setHours(0, 0, 0, 0);
    const u = await prisma.user.findMany({
      where: { id: { in: memberIds } },
      select: { id: true, name: true, email: true, role: true },
    });
    const ps = await prisma.timesheetSubmission.findMany({
      where: { userId: { in: memberIds } },
      orderBy: { submittedAt: "desc" },
    });
    return [u, ps, start];
  })();

  const result = users.map((u) => {
    const userSubs = pendingSubs.filter((s) => s.userId === u.id);
    const pending = userSubs.filter((s) => s.status === "PENDING");
    const approvedThisWeek = userSubs.filter(
      (s) => (s.status === "APPROVED" || s.status === "EXPORTED") && new Date(s.reviewedAt ?? 0) >= weekStart
    );
    const lastSub = userSubs[0] ?? null;
    return {
      ...u,
      pendingCount: pending.length,
      pendingSeconds: pending.reduce((n, s) => n + s.billableSeconds, 0),
      approvedSecondsThisWeek: approvedThisWeek.reduce((n, s) => n + s.billableSeconds, 0),
      lastSubmittedAt: lastSub?.submittedAt ?? null,
    };
  });

  res.json(result);
});

// GET /manager/team/:userId/flags?from=&to= — sessions with inconsistency flags for drilldown badges
router.get("/team/:userId/flags", async (req: Request, res: Response): Promise<void> => {
  const { userId: managerId } = (req as AuthenticatedRequest).auth;
  const memberIds = await getTeamMemberIds(managerId);
  const targetId = req.params["userId"]!;
  if (!memberIds.includes(targetId)) { res.status(404).json({ error: "User not in your team" }); return; }

  const from = req.query["from"] ? new Date(req.query["from"] as string) : undefined;
  const to = req.query["to"] ? new Date(req.query["to"] as string) : undefined;

  const sessions = await prisma.timeTrackSession.findMany({
    where: {
      userId: targetId,
      inconsistencyFlags: { isEmpty: false },
      ...(from || to ? { startedAt: { ...(from && { gte: from }), ...(to && { lte: to }) } } : {}),
    },
    select: { id: true, startedAt: true, inconsistencyFlags: true },
    orderBy: { startedAt: "desc" },
  });
  res.json(sessions);
});

// GET /manager/team/:userId/entries?from=&to=
router.get("/team/:userId/entries", async (req: Request, res: Response): Promise<void> => {
  const { userId: managerId } = (req as AuthenticatedRequest).auth;
  const memberIds = await getTeamMemberIds(managerId);
  const targetId = req.params["userId"]!;

  if (!memberIds.includes(targetId)) {
    res.status(404).json({ error: "User not in your team" });
    return;
  }

  const from = req.query["from"] ? new Date(req.query["from"] as string) : undefined;
  const to = req.query["to"] ? new Date(req.query["to"] as string) : undefined;

  const entries = await prisma.timeTrackEntry.findMany({
    where: {
      userId: targetId,
      ...(from || to ? { startedAt: { ...(from && { gte: from }), ...(to && { lte: to }) } } : {}),
    },
    orderBy: { startedAt: "desc" },
  });

  res.json(entries);
});

// GET /manager/team/submissions
router.get("/team/submissions", async (req: Request, res: Response): Promise<void> => {
  const { userId } = (req as AuthenticatedRequest).auth;
  const memberIds = await getTeamMemberIds(userId);

  const submissions = await prisma.timesheetSubmission.findMany({
    where: { userId: { in: memberIds }, status: "PENDING" },
    orderBy: { submittedAt: "desc" },
  });
  res.json(submissions);
});

// GET /manager/team/submissions/:userId — drilldown
router.get("/team/submissions/:userId", async (req: Request, res: Response): Promise<void> => {
  const { userId: managerId } = (req as AuthenticatedRequest).auth;
  const memberIds = await getTeamMemberIds(managerId);
  const targetId = req.params["userId"]!;

  if (!memberIds.includes(targetId)) {
    res.status(404).json({ error: "User not in your team" });
    return;
  }

  const submissions = await prisma.timesheetSubmission.findMany({
    where: { userId: targetId },
    orderBy: { submittedAt: "desc" },
  });
  res.json(submissions);
});

const BatchApproveSchema = z.object({ submissionIds: z.array(z.string()).min(1) });

// POST /manager/submissions/batch-approve
router.post("/submissions/batch-approve",
  auditLog({ action: "submission.batch-approve", targetType: "TimesheetSubmission", getTargetId: () => "batch" }),
  async (req: Request, res: Response): Promise<void> => {
    const parsed = BatchApproveSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }

    const { userId: managerId } = (req as AuthenticatedRequest).auth;
    const memberIds = await getTeamMemberIds(managerId);

    const eligible = await prisma.timesheetSubmission.findMany({
      where: {
        id: { in: parsed.data.submissionIds },
        userId: { in: memberIds },
        status: "PENDING",
      },
    });

    if (eligible.length === 0) { res.json([]); return; }

    await prisma.timesheetSubmission.updateMany({
      where: { id: { in: eligible.map((s) => s.id) } },
      data: { status: "APPROVED", reviewedById: managerId, reviewedAt: new Date() },
    });

    const updated = await prisma.timesheetSubmission.findMany({
      where: { id: { in: eligible.map((s) => s.id) } },
    });
    res.json(updated);
  }
);

const RejectSchema = z.object({ comment: z.string().min(1) });

async function resolveSubmission(
  req: Request,
  res: Response,
  action: "approve" | "reject"
): Promise<void> {
  const { userId: managerId } = (req as AuthenticatedRequest).auth;
  const memberIds = await getTeamMemberIds(managerId);

  const sub = await prisma.timesheetSubmission.findFirst({
    where: { id: req.params["id"]!, userId: { in: memberIds } },
  });
  if (!sub) {
    res.status(404).json({ error: "Submission not found in your team" });
    return;
  }
  if (sub.status !== "PENDING") {
    res.status(409).json({ error: "Submission is not PENDING" });
    return;
  }

  let reviewerComment: string | undefined;
  if (action === "reject") {
    const parsed = RejectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    reviewerComment = parsed.data.comment;
  }

  const updated = await prisma.timesheetSubmission.update({
    where: { id: sub.id },
    data: {
      status: action === "approve" ? "APPROVED" : "REJECTED",
      reviewedById: managerId,
      reviewedAt: new Date(),
      ...(reviewerComment !== undefined && { reviewerComment }),
    },
  });

  if (action === "reject") {
    await prisma.timeTrackEntry.updateMany({
      where: { submissionId: sub.id },
      data: { status: "REJECTED" },
    });
  }

  res.json(updated);
}

// POST /manager/submissions/:id/approve
router.post(
  "/submissions/:id/approve",
  auditLog({ action: "submission.approve", targetType: "TimesheetSubmission", getTargetId: (req) => req.params["id"]! }),
  (req, res) => resolveSubmission(req, res, "approve")
);

// POST /manager/submissions/:id/reject
router.post(
  "/submissions/:id/reject",
  auditLog({ action: "submission.reject", targetType: "TimesheetSubmission", getTargetId: (req) => req.params["id"]!, getMetadata: (req) => ({ comment: (req.body as { comment?: string }).comment }) }),
  (req, res) => resolveSubmission(req, res, "reject")
);

// POST /manager/submissions/:id/export
router.post("/submissions/:id/export",
  auditLog({ action: "submission.export", targetType: "TimesheetSubmission", getTargetId: (req) => req.params["id"]! }),
  async (req: Request, res: Response): Promise<void> => {
  const { userId: managerId } = (req as AuthenticatedRequest).auth;
  const memberIds = await getTeamMemberIds(managerId);

  const sub = await prisma.timesheetSubmission.findFirst({
    where: { id: req.params["id"]!, userId: { in: memberIds } },
  });
  if (!sub) {
    res.status(404).json({ error: "Submission not found in your team" });
    return;
  }
  if (sub.status !== "APPROVED") {
    res.status(409).json({ error: "Submission must be APPROVED before export" });
    return;
  }

  const [updated, entries] = await prisma.$transaction([
    prisma.timesheetSubmission.update({
      where: { id: sub.id },
      data: { status: "EXPORTED", exportedAt: new Date() },
    }),
    prisma.timeTrackEntry.findMany({
      where: { submissionId: sub.id },
      include: { matter: { include: { client: true } } },
      orderBy: { startedAt: "asc" },
    }),
  ]);

  res.json({ submission: updated, entries });
});

// GET /manager/matters?from=&to= — time by matter across team
router.get("/matters", async (req: Request, res: Response): Promise<void> => {
  const { userId: managerId } = (req as AuthenticatedRequest).auth;
  const memberIds = await getTeamMemberIds(managerId);

  const from = req.query["from"] ? new Date(req.query["from"] as string) : undefined;
  const to = req.query["to"] ? new Date(req.query["to"] as string) : undefined;

  const entries = await prisma.timeTrackEntry.findMany({
    where: {
      userId: { in: memberIds },
      matterId: { not: null },
      ...(from || to ? { startedAt: { ...(from && { gte: from }), ...(to && { lte: to }) } } : {}),
    },
    include: {
      matter: { include: { client: true } },
      user: { select: { id: true, name: true } },
    },
    orderBy: { startedAt: "asc" },
  });

  // Group by matter
  const byMatter = new Map<string, {
    matterId: string; matterName: string; clientName: string;
    totalSeconds: number; billableSeconds: number;
    lawyers: Map<string, { userId: string; name: string; seconds: number }>;
  }>();

  for (const e of entries) {
    if (!e.matterId || !e.matter) continue;
    if (!byMatter.has(e.matterId)) {
      byMatter.set(e.matterId, {
        matterId: e.matterId,
        matterName: e.matter.name,
        clientName: e.matter.client.name,
        totalSeconds: 0,
        billableSeconds: 0,
        lawyers: new Map(),
      });
    }
    const group = byMatter.get(e.matterId)!;
    group.totalSeconds += e.billableSeconds;
    if (e.isBillable) group.billableSeconds += e.billableSeconds;
    const existing = group.lawyers.get(e.userId);
    if (existing) { existing.seconds += e.billableSeconds; }
    else { group.lawyers.set(e.userId, { userId: e.userId, name: e.user.name, seconds: e.billableSeconds }); }
  }

  const result = [...byMatter.values()].map((g) => ({
    ...g,
    lawyers: [...g.lawyers.values()],
  })).sort((a, b) => b.totalSeconds - a.totalSeconds);

  res.json(result);
});

export const managerRouter: IRouter = router;
