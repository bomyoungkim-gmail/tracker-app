import { useCallback, useEffect, useState } from "react";
import type { ApiEntry, ApiSubmission } from "../../lib/api.js";
import { useAuth } from "../../ctx/AuthContext.js";
import { formatIso, getMonthRange, shiftMonth } from "../../lib/period.js";
import { formatDuration } from "../../lib/time-format.js";
import { ApiError } from "../../lib/api.js";

type Tab = "submit" | "history";

export function SubmissionsPage() {
  const { api } = useAuth();
  const [tab, setTab] = useState<Tab>("submit");
  const [anchor, setAnchor] = useState(() => new Date());
  const [entries, setEntries] = useState<ApiEntry[]>([]);
  const [submissions, setSubmissions] = useState<ApiSubmission[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const range = getMonthRange(anchor);
  const from = formatIso(range.from);
  const to = formatIso(range.to);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getEntries({ from: range.from, to: range.to });
      const drafts = data.filter(e => e.status === "DRAFT");
      setEntries(drafts);
      setSelected(new Set(drafts.map(e => e.id)));
    } finally {
      setLoading(false);
    }
  }, [api, from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadSubmissions = useCallback(async () => {
    const data = await api.getSubmissions();
    setSubmissions(data.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)));
  }, [api]);

  useEffect(() => { if (tab === "submit") loadEntries(); }, [tab, loadEntries]);
  useEffect(() => { if (tab === "history") loadSubmissions(); }, [tab, loadSubmissions]);

  async function handleSubmit() {
    if (selected.size === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.createSubmission({
        entryIds: [...selected],
        periodStart: from,
        periodEnd: to,
      });
      await loadEntries();
      setTab("history");
    } catch (err) {
      if (err instanceof ApiError) setError(`Erro ${err.status}: ${err.message}`);
      else setError("Erro ao submeter.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReopen(id: string) {
    try {
      await api.deleteSubmission(id);
      await loadSubmissions();
    } catch (err) {
      if (err instanceof ApiError) alert(`Erro ${err.status}`);
    }
  }

  const monthLabel = anchor.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

  const tabStyle = (t: Tab): React.CSSProperties => ({
    padding: "6px 16px",
    border: "1px solid var(--color-border)",
    borderRadius: "var(--radius)",
    background: tab === t ? "var(--color-primary)" : "var(--color-surface)",
    color: tab === t ? "#fff" : "var(--color-text)",
    fontWeight: tab === t ? 600 : 400,
    cursor: "pointer",
  });

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 24 }}>
        <button style={tabStyle("submit")} onClick={() => setTab("submit")}>Submeter período</button>
        <button style={tabStyle("history")} onClick={() => setTab("history")}>Histórico</button>
      </div>

      {tab === "submit" && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
            <button onClick={() => setAnchor(d => shiftMonth(d, -1))} style={{ background: "var(--color-border)" }}>←</button>
            <span style={{ flex: 1, textAlign: "center", fontWeight: 600, textTransform: "capitalize" }}>{monthLabel}</span>
            <button onClick={() => setAnchor(d => shiftMonth(d, 1))} style={{ background: "var(--color-border)" }}>→</button>
          </div>

          {loading ? (
            <p style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>Carregando…</p>
          ) : entries.length === 0 ? (
            <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>
              Nenhuma entrada DRAFT neste período.
            </p>
          ) : (
            <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", overflow: "hidden", marginBottom: 16 }}>
              {entries.map(e => (
                <div key={e.id} style={{
                  display: "flex", alignItems: "center", gap: 12, padding: "10px 16px",
                  borderBottom: "1px solid var(--color-border)"
                }}>
                  <input
                    type="checkbox"
                    checked={selected.has(e.id)}
                    onChange={ev => {
                      const s = new Set(selected);
                      if (ev.target.checked) { s.add(e.id); } else { s.delete(e.id); }
                      setSelected(s);
                    }}
                  />
                  <span style={{ flex: 1, fontSize: 13 }}>
                    {new Date(e.startedAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })}
                    {e.description ? ` — ${e.description}` : ""}
                  </span>
                  <span style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>{formatDuration(e.billableSeconds)}</span>
                </div>
              ))}
            </div>
          )}

          {error && <p style={{ color: "var(--color-danger)", marginBottom: 8 }}>{error}</p>}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <span style={{ alignSelf: "center", color: "var(--color-text-secondary)", fontSize: 13 }}>
              {selected.size} entradas selecionadas
            </span>
            <button
              onClick={handleSubmit}
              disabled={submitting || selected.size === 0}
              style={{ background: "var(--color-primary)", color: "#fff" }}
            >
              {submitting ? "Submetendo…" : "Submeter"}
            </button>
          </div>
        </>
      )}

      {tab === "history" && (
        <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", overflow: "hidden" }}>
          {submissions.length === 0 ? (
            <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Nenhuma submissão.</p>
          ) : (
            submissions.map(sub => (
              <div key={sub.id} style={{
                display: "grid", gridTemplateColumns: "1fr auto auto", alignItems: "center",
                gap: 16, padding: "12px 16px", borderBottom: "1px solid var(--color-border)"
              }}>
                <div>
                  <div style={{ fontWeight: 500 }}>{sub.periodStart} – {sub.periodEnd}</div>
                  <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                    {new Date(sub.submittedAt).toLocaleDateString("pt-BR")} · {formatDuration(sub.billableSeconds)}
                  </div>
                  {sub.reviewerComment && (
                    <div style={{ fontSize: 12, color: "var(--color-warning)", marginTop: 2 }}>"{sub.reviewerComment}"</div>
                  )}
                </div>
                <StatusBadge status={sub.status} />
                {sub.status === "PENDING" && (
                  <button
                    onClick={() => handleReopen(sub.id)}
                    style={{ background: "var(--color-border)", fontSize: 12 }}
                  >
                    Reabrir
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: ApiSubmission["status"] }) {
  const colors: Record<ApiSubmission["status"], string> = {
    PENDING: "#d97706",
    APPROVED: "#16a34a",
    REJECTED: "#dc2626",
    EXPORTED: "#6b7280",
  };
  const labels: Record<ApiSubmission["status"], string> = {
    PENDING: "Pendente",
    APPROVED: "Aprovado",
    REJECTED: "Rejeitado",
    EXPORTED: "Exportado",
  };
  return (
    <span style={{
      color: colors[status], fontWeight: 600, fontSize: 12,
      border: `1px solid ${colors[status]}`, borderRadius: 4, padding: "2px 8px"
    }}>
      {labels[status]}
    </span>
  );
}
