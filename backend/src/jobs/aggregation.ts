import { prisma } from "../lib/prisma.js";
import {
  isActiveEvent,
  detectInconsistencies,
  DEFAULT_ACTIVITY_POLICY,
  type ActivityPolicy,
  type RawEvent,
  type SessionForAnalysis,
} from "@tracker/shared";

const GAP_THRESHOLD_SECONDS = 120; // 2 min gap → new session
const STALE_SESSION_SECONDS = 600; // 10 min without new event → finalize

interface AggregationOptions {
  /** Only re-flag existing unfinalized sessions (skip event grouping). */
  reflagOnly?: boolean;
  /** Finalize all open sessions (used in tests + force-upload). */
  finalizeAll?: boolean;
  /** Finalize only sessions stale for > STALE_SESSION_SECONDS (used by cron). */
  finalizeStale?: boolean;
}

export async function runAggregation(opts: AggregationOptions = {}): Promise<void> {
  if (opts.reflagOnly) {
    await reflagSessions();
    return;
  }

  const finalize = opts.finalizeAll ?? false;
  await groupEventsIntoSessions(finalize);
  await reflagSessions();

  if (opts.finalizeStale) {
    await finalizeStaleSessions();
    await promoteSessionsToEntries();
  } else if (opts.finalizeAll) {
    await finalizeAllSessions();
    await promoteSessionsToEntries();
  }
}

async function finalizeAllSessions(): Promise<void> {
  await prisma.timeTrackSession.updateMany({
    where: { finalized: false },
    data: { finalized: true },
  });
}

async function finalizeStaleSessions(): Promise<void> {
  const cutoff = new Date(Date.now() - STALE_SESSION_SECONDS * 1000);
  await prisma.timeTrackSession.updateMany({
    where: { finalized: false, updatedAt: { lt: cutoff } },
    data: { finalized: true },
  });
}

// ─── Event grouping ───────────────────────────────────────────────────────────

async function groupEventsIntoSessions(finalize: boolean): Promise<void> {
  // Fetch all un-aggregated events ordered by userId, matterId, processName, occurredAt
  const events = await prisma.timeTrackEvent.findMany({
    where: { timeTrackSessionId: null },
    orderBy: [{ userId: "asc" }, { matterId: "asc" }, { processName: "asc" }, { windowTitleHash: "asc" }, { occurredAt: "asc" }],
  });

  if (events.length === 0) return;

  // Group into runs — contiguous events with same key and gap < threshold
  type Run = typeof events;
  const runs: Run[] = [];
  let current: Run = [];

  for (const event of events) {
    if (current.length === 0) {
      current.push(event);
      continue;
    }
    const prev = current[current.length - 1]!;
    const sameKey =
      event.userId === prev.userId &&
      event.matterId === prev.matterId &&
      event.processName === prev.processName &&
      (event.windowTitleHash ?? null) === (prev.windowTitleHash ?? null);
    const gapSeconds =
      (event.occurredAt.getTime() - prev.occurredAt.getTime()) / 1000 - prev.durationSeconds;

    if (sameKey && gapSeconds < GAP_THRESHOLD_SECONDS) {
      current.push(event);
    } else {
      runs.push(current);
      current = [event];
    }
  }
  if (current.length > 0) runs.push(current);

  // Load policy per org (cache by orgId)
  const policyCache = new Map<string, ActivityPolicy>();
  const orgByUser = new Map<string, string>();

  for (const run of runs) {
    const userId = run[0]!.userId;
    if (!orgByUser.has(userId)) {
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { organizationId: true },
      });
      orgByUser.set(userId, user.organizationId);
    }
    const orgId = orgByUser.get(userId)!;

    if (!policyCache.has(orgId)) {
      const p = await prisma.agentPolicy.findUnique({ where: { organizationId: orgId } });
      policyCache.set(orgId, p
        ? {
            idleThresholdSeconds: p.idleThresholdSeconds,
            requireInputInActiveWindow: p.requireInputInActiveWindow,
            inputDensityEnabled: p.inputDensityEnabled,
            inputDensityMinEventsPerMin: p.inputDensityMinEventsPerMin,
          }
        : DEFAULT_ACTIVITY_POLICY);
    }
    const policy = policyCache.get(orgId)!;

    await createSessionFromRun(run, policy, finalize);
  }
}

async function createSessionFromRun(
  run: Awaited<ReturnType<typeof prisma.timeTrackEvent.findMany>>,
  policy: ActivityPolicy,
  finalize: boolean
): Promise<void> {
  const first = run[0]!;
  const last = run[run.length - 1]!;

  let activeSeconds = 0;
  let idleSeconds = 0;

  for (const ev of run) {
    const raw: RawEvent = {
      idempotencyKey: ev.idempotencyKey,
      occurredAt: ev.occurredAt,
      userId: ev.userId,
      agentInstanceId: ev.agentInstanceId,
      matterId: ev.matterId,
      durationSeconds: ev.durationSeconds,
      processName: ev.processName,
      hadInput: ev.hadInput,
      hadInputInActiveWindow: ev.hadInputInActiveWindow,
      isIdle: ev.isIdle,
      isPausedByUser: ev.isPausedByUser,
      powerState: ev.powerState as RawEvent["powerState"],
      agentVersion: ev.agentVersion,
      windowTitleHash: ev.windowTitleHash,
      activityPolicyVersion: ev.activityPolicyVersion,
    };
    if (isActiveEvent(raw, policy)) {
      activeSeconds += ev.durationSeconds;
    } else if (ev.isIdle) {
      idleSeconds += ev.durationSeconds;
    }
  }

  const session = await prisma.timeTrackSession.create({
    data: {
      userId: first.userId,
      matterId: first.matterId,
      startedAt: first.occurredAt,
      endedAt: new Date(last.occurredAt.getTime() + last.durationSeconds * 1000),
      activeSeconds,
      idleSeconds,
      primaryProcess: first.processName,
      inconsistencyFlags: [],
      finalized: finalize,
    },
  });

  // Link events to this session
  await prisma.timeTrackEvent.updateMany({
    where: { id: { in: run.map((e) => e.id) } },
    data: { timeTrackSessionId: session.id },
  });
}

// ─── Re-flag sessions ─────────────────────────────────────────────────────────

async function reflagSessions(): Promise<void> {
  const sessions = await prisma.timeTrackSession.findMany({
    where: { finalized: false },
  });

  for (const session of sessions) {
    const orgId = (
      await prisma.user.findUniqueOrThrow({
        where: { id: session.userId },
        select: { organizationId: true },
      })
    ).organizationId;

    const p = await prisma.agentPolicy.findUnique({ where: { organizationId: orgId } });
    const policy: ActivityPolicy = p
      ? {
          idleThresholdSeconds: p.idleThresholdSeconds,
          requireInputInActiveWindow: p.requireInputInActiveWindow,
          inputDensityEnabled: p.inputDensityEnabled,
          inputDensityMinEventsPerMin: p.inputDensityMinEventsPerMin,
        }
      : DEFAULT_ACTIVITY_POLICY;

    const forAnalysis: SessionForAnalysis = {
      startedAt: session.startedAt,
      endedAt: session.endedAt ?? new Date(),
      activeSeconds: session.activeSeconds,
      idleSeconds: session.idleSeconds,
      events: [],
    };

    const flags = detectInconsistencies(forAnalysis, policy);
    const flagsChanged =
      flags.length !== session.inconsistencyFlags.length ||
      flags.some((f) => !session.inconsistencyFlags.includes(f));

    if (flagsChanged) {
      await prisma.timeTrackSession.update({
        where: { id: session.id },
        data: { inconsistencyFlags: flags },
      });
    }
  }

  // Sync ENTRY_NO_DESCRIPTION across ALL sessions (including finalized)
  await syncEntryDescriptionFlags();
}

async function syncEntryDescriptionFlags(): Promise<void> {
  // Sessions whose entry now HAS a description — clear the flag
  const entriesWithDesc = await prisma.timeTrackEntry.findMany({
    where: { description: { not: null } },
    select: { sessionIds: true },
  });
  const sessionIdsWithDesc = new Set(entriesWithDesc.flatMap((e) => e.sessionIds));

  if (sessionIdsWithDesc.size > 0) {
    const sessions = await prisma.timeTrackSession.findMany({
      where: {
        id: { in: [...sessionIdsWithDesc] },
        inconsistencyFlags: { has: "ENTRY_NO_DESCRIPTION" },
      },
    });
    for (const session of sessions) {
      await prisma.timeTrackSession.update({
        where: { id: session.id },
        data: {
          inconsistencyFlags: session.inconsistencyFlags.filter(
            (f) => f !== "ENTRY_NO_DESCRIPTION"
          ),
        },
      });
    }
  }
}

// ─── Promote sessions → entries ───────────────────────────────────────────────

async function promoteSessionsToEntries(): Promise<void> {
  // Find finalized sessions not yet linked to any entry
  const allSessions = await prisma.timeTrackSession.findMany({
    where: { finalized: true },
  });

  const linked = new Set(
    (await prisma.timeTrackEntry.findMany({ select: { sessionIds: true } }))
      .flatMap((e) => e.sessionIds)
  );

  const unlinked = allSessions.filter((s) => !linked.has(s.id));
  if (unlinked.length === 0) return;

  // Group by (userId, primaryProcess, matterId, UTC calendar day)
  type GroupKey = string;
  const groups = new Map<GroupKey, typeof unlinked>();

  for (const s of unlinked) {
    const day = s.startedAt.toISOString().slice(0, 10); // YYYY-MM-DD UTC
    const key: GroupKey = `${s.userId}||${s.primaryProcess}||${s.matterId ?? ""}||${day}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(s);
  }

  for (const sessions of groups.values()) {
    sessions.sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
    const first = sessions[0]!;
    const last = sessions[sessions.length - 1]!;

    await prisma.timeTrackEntry.create({
      data: {
        userId: first.userId,
        matterId: first.matterId,
        primaryProcess: first.primaryProcess,
        sessionIds: sessions.map((s) => s.id),
        startedAt: first.startedAt,
        endedAt: last.endedAt ?? new Date(),
        billableSeconds: sessions.reduce((sum, s) => sum + s.activeSeconds, 0),
        status: "DRAFT",
        // description starts null — flag sessions so manager sees the gap
      },
    });

    // Flag all sessions backing this entry as lacking description
    for (const session of sessions) {
      if (!session.inconsistencyFlags.includes("ENTRY_NO_DESCRIPTION")) {
        await prisma.timeTrackSession.update({
          where: { id: session.id },
          data: { inconsistencyFlags: [...session.inconsistencyFlags, "ENTRY_NO_DESCRIPTION"] },
        });
      }
    }
  }
}
