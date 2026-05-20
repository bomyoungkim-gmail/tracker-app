import type { ApiExportEntry, ApiSubmission } from "./api.js";
import { formatDuration } from "./time-format.js";

function esc(v: string): string {
  if (v.includes(",") || v.includes('"') || v.includes("\n")) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

export function buildSubmissionCsv(submission: ApiSubmission, entries: ApiExportEntry[]): string {
  const header = ["Data", "Cliente", "Assunto", "Descrição", "Início", "Fim", "Duração", "Cobrável"];
  const rows = entries.map(e => {
    const date = new Date(e.startedAt).toLocaleDateString("pt-BR", { timeZone: "UTC" });
    const start = new Date(e.startedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
    const end = new Date(e.endedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
    return [
      date,
      e.matter?.client.name ?? "",
      e.matter?.name ?? "",
      e.description ?? "",
      start,
      end,
      formatDuration(e.billableSeconds),
      e.isBillable ? "Sim" : "Não",
    ].map(esc).join(",");
  });

  const summary = `Período: ${submission.periodStart} – ${submission.periodEnd}`;
  return [summary, "", header.map(esc).join(","), ...rows].join("\r\n");
}

export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob(["﻿" + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
