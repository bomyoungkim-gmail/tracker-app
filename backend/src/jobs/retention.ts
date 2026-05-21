import { prisma } from "../lib/prisma.js";

const RETENTION_DAYS = 180;

export async function runRetention(): Promise<void> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

  // Delete old events
  await prisma.timeTrackEvent.deleteMany({ where: { occurredAt: { lt: cutoff } } });

  // Delete old sessions
  await prisma.timeTrackSession.deleteMany({ where: { startedAt: { lt: cutoff } } });

  // Delete old DRAFT/REJECTED/SUBMITTED entries — keep APPROVED (5-year legal retention)
  await prisma.timeTrackEntry.deleteMany({
    where: {
      startedAt: { lt: cutoff },
      status: { notIn: ["APPROVED"] },
    },
  });
}
