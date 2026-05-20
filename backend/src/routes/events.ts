import { Router, type IRouter } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/require-auth.js";
import { normalizeEvent, type RawEvent } from "@tracker/shared";
import { runAggregation } from "../jobs/aggregation.js";
import type { Request, Response } from "express";

const router = Router();

const EventPayloadSchema = z.object({
  idempotencyKey: z.string().min(1),
  occurredAt: z.coerce.date(),
  matterId: z.string().cuid().nullable().optional(),
  durationSeconds: z.number().int().positive(),
  processName: z.string().min(1),
  hadInput: z.boolean(),
  isIdle: z.boolean(),
  isPausedByUser: z.boolean(),
  powerState: z.enum(["awake", "locked", "sleep"]),
  windowTitle: z.string().optional(),
  windowTitleHash: z.string().optional(),
  hadInputInActiveWindow: z.boolean().optional(),
  activityPolicyVersion: z.string().optional(),
});

const BatchSchema = z.object({
  agentInstanceId: z.string().cuid(),
  agentVersion: z.string().min(1),
  events: z.array(EventPayloadSchema).min(1).max(500),
});

router.post(
  "/batch",
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const parsed = BatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const { agentInstanceId, agentVersion, events } = parsed.data;
    const auth = (req as AuthenticatedRequest).auth;

    const archivedMatters = await prisma.matter.findMany({
      where: {
        archivedAt: { not: null },
        client: { organizationId: auth.organizationId },
      },
      select: { id: true },
    });
    const archivedMatterIds = new Set(archivedMatters.map((m) => m.id));

    const rows = events.map((event) => {
      const raw: RawEvent = {
        idempotencyKey: event.idempotencyKey,
        occurredAt: event.occurredAt,
        userId: auth.userId,
        agentInstanceId,
        matterId: event.matterId ?? null,
        durationSeconds: event.durationSeconds,
        processName: event.processName,
        hadInput: event.hadInput,
        isIdle: event.isIdle,
        isPausedByUser: event.isPausedByUser,
        powerState: event.powerState,
        agentVersion,
        windowTitleHash: event.windowTitleHash ?? null,
        ...(event.hadInputInActiveWindow !== undefined && { hadInputInActiveWindow: event.hadInputInActiveWindow }),
        ...(event.activityPolicyVersion !== undefined && { activityPolicyVersion: event.activityPolicyVersion }),
      };
      const normalized = normalizeEvent(raw, { archivedMatterIds });
      return {
        idempotencyKey: normalized.idempotencyKey,
        userId: normalized.userId,
        agentInstanceId: normalized.agentInstanceId,
        matterId: normalized.matterId,
        occurredAt: normalized.occurredAt,
        durationSeconds: normalized.durationSeconds,
        processName: normalized.processName,
        hadInput: normalized.hadInput,
        hadInputInActiveWindow: normalized.hadInputInActiveWindow,
        isIdle: normalized.isIdle,
        isPausedByUser: normalized.isPausedByUser,
        powerState: normalized.powerState,
        activityPolicyVersion: normalized.activityPolicyVersion,
        agentVersion: normalized.agentVersion,
        windowTitle: event.windowTitle ?? null,
        windowTitleHash: normalized.windowTitleHash,
      };
    });

    const result = await prisma.timeTrackEvent.createMany({
      data: rows,
      skipDuplicates: true,
    });

    if (result.count > 0 && process.env["NODE_ENV"] !== "test") {
      runAggregation({ finalizeAll: true }).catch(console.error);
    }

    res.json({ accepted: result.count });
  }
);

export const eventsRouter: IRouter = router;
