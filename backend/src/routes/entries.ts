import { Router, type IRouter } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import type { Request, Response } from "express";

const router = Router();

router.use(requireAuth);

// GET /entries/uncategorized — must be before /:id
router.get("/uncategorized", async (req: Request, res: Response): Promise<void> => {
  const { userId } = (req as AuthenticatedRequest).auth;
  const entries = await prisma.timeTrackEntry.findMany({
    where: { userId, matterId: null },
    orderBy: { startedAt: "desc" },
  });
  res.json(entries);
});

// GET /entries?from=&to=
router.get("/", async (req: Request, res: Response): Promise<void> => {
  const from = req.query["from"] ? new Date(req.query["from"] as string) : undefined;
  const to = req.query["to"] ? new Date(req.query["to"] as string) : undefined;
  const { userId } = (req as AuthenticatedRequest).auth;

  const entries = await prisma.timeTrackEntry.findMany({
    where: {
      userId,
      ...(from || to
        ? {
            startedAt: {
              ...(from && { gte: from }),
              ...(to && { lte: new Date(new Date(to).getTime() + 86400_000) }),
            },
          }
        : {}),
    },
    orderBy: { startedAt: "desc" },
  });
  res.json(entries);
});

const BulkBillableSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isBillable: z.boolean(),
});

// PATCH /entries/bulk-billable — mark all DRAFT entries on a date as billable or not
router.patch("/bulk-billable", async (req: Request, res: Response): Promise<void> => {
  const parsed = BulkBillableSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }

  const { userId } = (req as AuthenticatedRequest).auth;
  const dayStart = new Date(`${parsed.data.date}T00:00:00.000Z`);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);

  const result = await prisma.timeTrackEntry.updateMany({
    where: { userId, status: "DRAFT", startedAt: { gte: dayStart, lt: dayEnd } },
    data: { isBillable: parsed.data.isBillable },
  });

  res.json({ updated: result.count });
});

const UpdateEntrySchema = z.object({
  matterId: z.string().cuid().nullable().optional(),
  description: z.string().nullable().optional(),
  isBillable: z.boolean().optional(),
});

// PUT /entries/:id
router.put("/:id", async (req: Request, res: Response): Promise<void> => {
  const parsed = UpdateEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { userId } = (req as AuthenticatedRequest).auth;
  const entry = await prisma.timeTrackEntry.findFirst({
    where: { id: req.params["id"]!, userId },
  });
  if (!entry) {
    res.status(404).json({ error: "Entry not found" });
    return;
  }
  if (entry.status !== "DRAFT") {
    res.status(409).json({ error: "Only DRAFT entries can be edited" });
    return;
  }

  const { matterId, description, isBillable } = parsed.data;
  const updated = await prisma.timeTrackEntry.update({
    where: { id: entry.id },
    data: {
      ...(matterId !== undefined && { matterId }),
      ...(description !== undefined && { description }),
      ...(isBillable !== undefined && { isBillable }),
    },
  });
  res.json(updated);
});

const MergeSchema = z.object({
  entryIds: z.array(z.string().cuid()).min(2),
});

// POST /entries/merge — must be before /:id
router.post("/merge", async (req: Request, res: Response): Promise<void> => {
  const parsed = MergeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { userId } = (req as AuthenticatedRequest).auth;
  const { entryIds } = parsed.data;

  const entries = await prisma.timeTrackEntry.findMany({
    where: { id: { in: entryIds }, userId },
    orderBy: { startedAt: "asc" },
  });

  if (entries.length !== entryIds.length) {
    res.status(404).json({ error: "One or more entries not found" });
    return;
  }

  if (entries.some((e) => e.status !== "DRAFT")) {
    res.status(409).json({ error: "All entries must be DRAFT to merge" });
    return;
  }

  const startedAt = entries[0]!.startedAt;
  const endedAt = entries.reduce((max, e) => (e.endedAt > max ? e.endedAt : max), entries[0]!.endedAt);
  const billableSeconds = entries.reduce((sum, e) => sum + e.billableSeconds, 0);
  const sessionIds = [...new Set(entries.flatMap((e) => e.sessionIds))];
  const first = entries[0]!;

  const merged = await prisma.$transaction(async (tx) => {
    await tx.timeTrackEntry.deleteMany({ where: { id: { in: entryIds } } });
    return tx.timeTrackEntry.create({
      data: {
        userId,
        matterId: first.matterId,
        primaryProcess: first.primaryProcess,
        description: first.description,
        isBillable: first.isBillable,
        sessionIds,
        startedAt,
        endedAt,
        billableSeconds,
        status: "DRAFT",
      },
    });
  });

  res.json(merged);
});

const SplitSchema = z.object({
  splitAtSeconds: z.number().int().positive(),
});

// POST /entries/:id/split
router.post("/:id/split", async (req: Request, res: Response): Promise<void> => {
  const parsed = SplitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { userId } = (req as AuthenticatedRequest).auth;
  const entry = await prisma.timeTrackEntry.findFirst({ where: { id: req.params["id"]!, userId } });
  if (!entry) {
    res.status(404).json({ error: "Entry not found" });
    return;
  }
  if (entry.status !== "DRAFT") {
    res.status(409).json({ error: "Only DRAFT entries can be split" });
    return;
  }

  const totalSeconds = Math.round((entry.endedAt.getTime() - entry.startedAt.getTime()) / 1000);
  const { splitAtSeconds } = parsed.data;

  if (splitAtSeconds <= 0 || splitAtSeconds >= totalSeconds) {
    res.status(400).json({ error: "splitAtSeconds must be within the entry duration" });
    return;
  }

  const splitPoint = new Date(entry.startedAt.getTime() + splitAtSeconds * 1000);
  const ratio = splitAtSeconds / totalSeconds;
  const billableA = Math.round(entry.billableSeconds * ratio);
  const billableB = entry.billableSeconds - billableA;

  const [entryA, entryB] = await prisma.$transaction(async (tx) => {
    await tx.timeTrackEntry.delete({ where: { id: entry.id } });
    const a = await tx.timeTrackEntry.create({
      data: {
        userId,
        matterId: entry.matterId,
        primaryProcess: entry.primaryProcess,
        description: entry.description,
        isBillable: entry.isBillable,
        sessionIds: entry.sessionIds,
        startedAt: entry.startedAt,
        endedAt: splitPoint,
        billableSeconds: billableA,
        status: "DRAFT",
      },
    });
    const b = await tx.timeTrackEntry.create({
      data: {
        userId,
        matterId: entry.matterId,
        primaryProcess: entry.primaryProcess,
        description: entry.description,
        isBillable: entry.isBillable,
        sessionIds: entry.sessionIds,
        startedAt: splitPoint,
        endedAt: entry.endedAt,
        billableSeconds: billableB,
        status: "DRAFT",
      },
    });
    return [a, b] as const;
  });

  res.json([entryA, entryB]);
});

export const entriesRouter: IRouter = router;
