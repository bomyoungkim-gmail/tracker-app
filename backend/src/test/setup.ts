import { execSync } from "node:child_process";
import { prisma } from "../lib/prisma.js";

process.env["DATABASE_URL"] = process.env["DATABASE_URL_TEST"] ??
  "postgresql://tracker:tracker@localhost:5433/tracker_test";

// Deletes all rows in dependency order — safe to call from any test's beforeEach.
export async function cleanAll(): Promise<void> {
  await prisma.timeTrackEntry.deleteMany();
  await prisma.timesheetSubmission.deleteMany();
  await prisma.timeTrackSession.deleteMany();
  await prisma.timeTrackEvent.deleteMany();
  await prisma.agentInstance.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.team.deleteMany();
  await prisma.matter.deleteMany();
  await prisma.client.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
  await prisma.agentPolicy.deleteMany();
  await prisma.organization.deleteMany();
}

export async function resetDatabase(): Promise<void> {
  execSync("pnpm prisma migrate reset --force --skip-seed", {
    cwd: new URL("../../", import.meta.url).pathname,
    stdio: "pipe",
  });
}
