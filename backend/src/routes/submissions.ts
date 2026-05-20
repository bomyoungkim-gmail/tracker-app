import { Router, type IRouter } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import type { Request, Response } from "express";

const router = Router();

router.use(requireAuth);

const CreateSubmissionSchema = z.object({
  entryIds: z.array(z.string().cuid()).min(1),
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
});

// POST /submissions
router.post("/", async (req: Request, res: Response): Promise<void> => {
  const parsed = CreateSubmissionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { userId, organizationId } = (req as AuthenticatedRequest).auth;
  const { entryIds, periodStart, periodEnd } = parsed.data;

  const entries = await prisma.timeTrackEntry.findMany({
    where: { id: { in: entryIds } },
  });

  if (entries.some((e) => e.userId !== userId)) {
    res.status(403).json({ error: "Cannot submit entries belonging to another user" });
    return;
  }
  if (entries.some((e) => e.status !== "DRAFT")) {
    res.status(409).json({ error: "All entries must be in DRAFT status" });
    return;
  }

  const totalSeconds = entries.reduce((sum, e) => sum + e.billableSeconds, 0);
  const billableSeconds = entries.filter((e) => e.isBillable).reduce((sum, e) => sum + e.billableSeconds, 0);

  const submission = await prisma.$transaction(async (tx) => {
    const sub = await tx.timesheetSubmission.create({
      data: {
        userId,
        organizationId,
        periodStart,
        periodEnd,
        totalSeconds,
        billableSeconds,
        status: "PENDING",
        entries: { connect: entryIds.map((id) => ({ id })) },
      },
    });
    await tx.timeTrackEntry.updateMany({
      where: { id: { in: entryIds } },
      data: { status: "SUBMITTED", submissionId: sub.id },
    });
    return sub;
  });

  res.status(201).json(submission);
});

// GET /submissions
router.get("/", async (req: Request, res: Response): Promise<void> => {
  const { userId } = (req as AuthenticatedRequest).auth;
  const submissions = await prisma.timesheetSubmission.findMany({
    where: { userId },
    orderBy: { submittedAt: "desc" },
  });
  res.json(submissions);
});

// DELETE /submissions/:id — reopen (PENDING only)
router.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  const { userId } = (req as AuthenticatedRequest).auth;
  const deleteId = req.params["id"]!;
  const sub = await prisma.timesheetSubmission.findFirst({
    where: { id: deleteId, userId },
    include: { entries: true },
  });
  if (!sub) {
    res.status(404).json({ error: "Submission not found" });
    return;
  }
  if (sub.status !== "PENDING") {
    res.status(409).json({ error: "Only PENDING submissions can be reopened" });
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.timeTrackEntry.updateMany({
      where: { submissionId: sub.id },
      data: { status: "DRAFT", submissionId: null },
    });
    await tx.timesheetSubmission.delete({ where: { id: sub.id } });
  });

  res.status(204).send();
});

// GET /submissions/:id/export/csv
router.get("/:id/export/csv", async (req: Request, res: Response): Promise<void> => {
  const { userId } = (req as AuthenticatedRequest).auth;
  const subId = req.params["id"]!;
  const sub = await prisma.timesheetSubmission.findFirst({
    where: { id: subId, userId },
  });
  if (!sub) { res.status(404).json({ error: "Submission not found" }); return; }

  const entries = await prisma.timeTrackEntry.findMany({
    where: { submissionId: sub.id },
    include: { matter: { include: { client: true } } },
    orderBy: { startedAt: "asc" },
  });

  const rows: string[][] = [
    ["Data", "Início", "Fim", "Cliente", "Matter", "App", "Horas", "Faturável", "Descrição"],
    ...entries.map((e) => [
      e.startedAt.toISOString().slice(0, 10),
      e.startedAt.toISOString().slice(11, 16),
      e.endedAt.toISOString().slice(11, 16),
      e.matter?.client.name ?? "",
      e.matter?.name ?? "",
      e.primaryProcess,
      (e.billableSeconds / 3600).toFixed(2),
      e.isBillable ? "Sim" : "Não",
      e.description ?? "",
    ]),
  ];

  const csv = rows.map((r) => r.map((v: string) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const filename = `timesheet-${sub.periodStart.toISOString().slice(0, 10)}_${sub.periodEnd.toISOString().slice(0, 10)}.csv`;

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send("﻿" + csv); // BOM for Excel
});

export const submissionsRouter: IRouter = router;
