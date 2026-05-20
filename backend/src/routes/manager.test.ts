import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { cleanAll } from "../test/setup.js";

const app = createApp();

let managerToken: string;
let managerId: string;
let lawyerId: string;
let orgId: string;
let teamId: string;
let submissionId: string;

beforeEach(async () => {
  await cleanAll();

  // Org + agentPolicy created by register
  const managerReg = await request(app).post("/auth/register").send({
    email: "manager@firma.com",
    password: "senha1234",
    name: "Carlos Gestor",
    organizationName: "Firma Teste",
  });
  managerId = managerReg.body.user.id;
  orgId = managerReg.body.user.organizationId;

  // Promote to MANAGER, then re-login to get a token with the updated role
  await prisma.user.update({ where: { id: managerId }, data: { role: "MANAGER" } });
  const relogin = await request(app).post("/auth/login").send({ email: "manager@firma.com", password: "senha1234" });
  managerToken = relogin.body.accessToken;

  // Create a lawyer in the same org
  const lawyer = await prisma.user.create({
    data: { organizationId: orgId, email: "lawyer@firma.com", passwordHash: "h", name: "Ana", role: "LAWYER" },
  });
  lawyerId = lawyer.id;

  // Create team with manager and add lawyer
  const team = await prisma.team.create({
    data: { organizationId: orgId, name: "Equipe A", managerId },
  });
  teamId = team.id;
  await prisma.teamMember.create({ data: { userId: lawyerId, teamId } });

  // Create a PENDING submission for the lawyer
  const sub = await prisma.timesheetSubmission.create({
    data: {
      userId: lawyerId,
      organizationId: orgId,
      periodStart: new Date("2026-01-01"),
      periodEnd: new Date("2026-01-31"),
      totalSeconds: 3600,
      billableSeconds: 3600,
      status: "PENDING",
    },
  });
  submissionId = sub.id;
});

describe("POST /manager/submissions/batch-approve", () => {
  it("approves multiple PENDING submissions from the team", async () => {
    const sub2 = await prisma.timesheetSubmission.create({
      data: {
        userId: lawyerId, organizationId: orgId,
        periodStart: new Date("2026-02-01"), periodEnd: new Date("2026-02-28"),
        totalSeconds: 7200, billableSeconds: 7200, status: "PENDING",
      },
    });

    const res = await request(app)
      .post("/manager/submissions/batch-approve")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ submissionIds: [submissionId, sub2.id] });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body.every((s: { status: string }) => s.status === "APPROVED")).toBe(true);
    expect(res.body.every((s: { reviewedById: string }) => s.reviewedById === managerId)).toBe(true);
  });

  it("ignores submissions outside the team scope", async () => {
    const outsider = await prisma.user.create({
      data: { organizationId: orgId, email: "out@firma.com", passwordHash: "h", name: "X", role: "LAWYER" },
    });
    const foreignSub = await prisma.timesheetSubmission.create({
      data: { userId: outsider.id, organizationId: orgId, periodStart: new Date("2026-01-01"), periodEnd: new Date("2026-01-31"), totalSeconds: 0, billableSeconds: 0, status: "PENDING" },
    });

    const res = await request(app)
      .post("/manager/submissions/batch-approve")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ submissionIds: [submissionId, foreignSub.id] });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe(submissionId);
  });

  it("skips non-PENDING submissions silently", async () => {
    await prisma.timesheetSubmission.update({ where: { id: submissionId }, data: { status: "APPROVED" } });

    const res = await request(app)
      .post("/manager/submissions/batch-approve")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ submissionIds: [submissionId] });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });
});

describe("GET /manager/team/submissions", () => {
  it("returns pending submissions from team members", async () => {
    const res = await request(app)
      .get("/manager/team/submissions")
      .set("Authorization", `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].userId).toBe(lawyerId);
  });

  it("does not return submissions from lawyers outside the team", async () => {
    const outsider = await prisma.user.create({
      data: { organizationId: orgId, email: "outsider@firma.com", passwordHash: "h", name: "X", role: "LAWYER" },
    });
    await prisma.timesheetSubmission.create({
      data: {
        userId: outsider.id,
        organizationId: orgId,
        periodStart: new Date("2026-01-01"),
        periodEnd: new Date("2026-01-31"),
        totalSeconds: 0,
        billableSeconds: 0,
        status: "PENDING",
      },
    });

    const res = await request(app)
      .get("/manager/team/submissions")
      .set("Authorization", `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1); // only the team member's
  });

  it("rejects non-manager with 403", async () => {
    const lawyerReg = await request(app).post("/auth/login").send({
      email: "lawyer@firma.com",
      password: "senha1234",
    });
    // lawyer has no password set via hash — skip login, use direct token approach
    // Just verify a LAWYER token gets 403 by re-registering
    const lwReg = await request(app).post("/auth/register").send({
      email: "newlawyer@firma.com",
      password: "senha1234",
      name: "Nova",
      organizationId: orgId,
    });
    const res = await request(app)
      .get("/manager/team/submissions")
      .set("Authorization", `Bearer ${lwReg.body.accessToken}`);

    expect(res.status).toBe(403);
  });
});

describe("POST /manager/submissions/:id/approve", () => {
  it("approves a team member's submission", async () => {
    const res = await request(app)
      .post(`/manager/submissions/${submissionId}/approve`)
      .set("Authorization", `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("APPROVED");
    expect(res.body.reviewedById).toBe(managerId);
  });

  it("returns 404 for submission outside the team", async () => {
    const outsider = await prisma.user.create({
      data: { organizationId: orgId, email: "out@firma.com", passwordHash: "h", name: "X", role: "LAWYER" },
    });
    const foreignSub = await prisma.timesheetSubmission.create({
      data: { userId: outsider.id, organizationId: orgId, periodStart: new Date("2026-01-01"), periodEnd: new Date("2026-01-31"), totalSeconds: 0, billableSeconds: 0, status: "PENDING" },
    });

    const res = await request(app)
      .post(`/manager/submissions/${foreignSub.id}/approve`)
      .set("Authorization", `Bearer ${managerToken}`);

    expect(res.status).toBe(404);
  });
});

describe("POST /manager/submissions/:id/reject", () => {
  it("rejects a team member's submission with a comment", async () => {
    const res = await request(app)
      .post(`/manager/submissions/${submissionId}/reject`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ comment: "Faltam descrições" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("REJECTED");
    expect(res.body.reviewerComment).toBe("Faltam descrições");
  });
});

describe("POST /manager/submissions/:id/export", () => {
  let clientId: string;
  let matterId: string;
  let entryId: string;

  beforeEach(async () => {
    // Create client + matter
    const client = await prisma.client.create({
      data: { organizationId: orgId, name: "Cliente A" },
    });
    clientId = client.id;
    const matter = await prisma.matter.create({
      data: { clientId, name: "Processo 001", active: true },
    });
    matterId = matter.id;

    // Create an entry linked to the submission
    const entry = await prisma.timeTrackEntry.create({
      data: {
        userId: lawyerId,
        matterId,
        startedAt: new Date("2026-01-10T09:00:00Z"),
        endedAt: new Date("2026-01-10T10:00:00Z"),
        billableSeconds: 3600,
        isBillable: true,
        description: "Audiência",
        status: "SUBMITTED",
        submissionId,
      },
    });
    entryId = entry.id;

    // Approve the submission first
    await prisma.timesheetSubmission.update({
      where: { id: submissionId },
      data: { status: "APPROVED", reviewedById: managerId, reviewedAt: new Date() },
    });
  });

  it("marks an APPROVED submission as EXPORTED and returns entries with matter/client", async () => {
    const res = await request(app)
      .post(`/manager/submissions/${submissionId}/export`)
      .set("Authorization", `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.submission.status).toBe("EXPORTED");
    expect(res.body.submission.exportedAt).toBeTruthy();
    expect(res.body.entries).toHaveLength(1);
    expect(res.body.entries[0].id).toBe(entryId);
    expect(res.body.entries[0].matter.name).toBe("Processo 001");
    expect(res.body.entries[0].matter.client.name).toBe("Cliente A");
  });

  it("returns 409 if submission is not APPROVED", async () => {
    // Set back to PENDING
    await prisma.timesheetSubmission.update({
      where: { id: submissionId },
      data: { status: "PENDING" },
    });

    const res = await request(app)
      .post(`/manager/submissions/${submissionId}/export`)
      .set("Authorization", `Bearer ${managerToken}`);

    expect(res.status).toBe(409);
  });

  it("returns 404 for submission outside the team", async () => {
    const outsider = await prisma.user.create({
      data: { organizationId: orgId, email: "out2@firma.com", passwordHash: "h", name: "X", role: "LAWYER" },
    });
    const foreignSub = await prisma.timesheetSubmission.create({
      data: {
        userId: outsider.id, organizationId: orgId,
        periodStart: new Date("2026-01-01"), periodEnd: new Date("2026-01-31"),
        totalSeconds: 0, billableSeconds: 0, status: "APPROVED",
      },
    });

    const res = await request(app)
      .post(`/manager/submissions/${foreignSub.id}/export`)
      .set("Authorization", `Bearer ${managerToken}`);

    expect(res.status).toBe(404);
  });
});
