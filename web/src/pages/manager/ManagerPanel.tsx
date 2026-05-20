import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { ApiSubmission, ApiTeamMember, ApiEntry, ApiMatterSummary } from "../../lib/api.js";
import { ApiError } from "../../lib/api.js";
import { useAuth } from "../../ctx/AuthContext.js";
import { formatDuration, formatHours } from "../../lib/time-format.js";
import { formatIso, getMonthRange, shiftMonth } from "../../lib/period.js";
import { buildSubmissionCsv, downloadCsv } from "../../lib/csv.js";

type Tab = "overview" | "pending" | "approved" | "matters";

// ── Status badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: ApiSubmission["status"] }) {
  const colors: Record<ApiSubmission["status"], string> = {
    PENDING: "#d97706", APPROVED: "#16a34a", REJECTED: "#dc2626", EXPORTED: "#6b7280",
  };
  const labels: Record<ApiSubmission["status"], string> = {
    PENDING: "Pendente", APPROVED: "Aprovado", REJECTED: "Rejeitado", EXPORTED: "Exportado",
  };
  return (
    <span style={{ color: colors[status], fontWeight: 600, fontSize: 12, border: `1px solid ${colors[status]}`, borderRadius: 4, padding: "2px 8px", flexShrink: 0 }}>
      {labels[status]}
    </span>
  );
}

// ── Privacy blur (LGPD) ───────────────────────────────────────────────────────

function BlurredText({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      style={{
        filter: revealed ? "none" : "blur(4px)",
        cursor: "pointer",
        userSelect: revealed ? "text" : "none",
        transition: "filter 0.2s",
        ...style,
      }}
      title={revealed ? undefined : "Clique para revelar"}
      onClick={() => setRevealed(v => !v)}
    >
      {children}
    </span>
  );
}

// ── Team overview ─────────────────────────────────────────────────────────────

interface OverviewProps { onDrilldown: (member: ApiTeamMember) => void }

function TeamOverview({ onDrilldown }: OverviewProps) {
  const { api } = useAuth();
  const [members, setMembers] = useState<ApiTeamMember[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    api.getTeam().then(setMembers).finally(() => setLoading(false));
  }, [api]);

  const totalPendingH = members.reduce((s, m) => s + m.pendingSeconds, 0);
  const totalApprovedH = members.reduce((s, m) => s + m.approvedSecondsThisWeek, 0);
  const pendingCount = members.reduce((s, m) => s + m.pendingCount, 0);

  if (loading) return <p style={{ textAlign: "center", padding: 32, color: "var(--color-text-secondary)" }}>Carregando…</p>;

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
        {[
          { label: "Horas pendentes (equipe)", value: formatHours(totalPendingH), accent: "#d97706" },
          { label: "Horas aprovadas esta semana", value: formatHours(totalApprovedH), accent: "#16a34a" },
          { label: "Submissões aguardando revisão", value: String(pendingCount), accent: "var(--color-primary)" },
        ].map(kpi => (
          <div key={kpi.label} style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", padding: "16px 20px" }}>
            <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 6 }}>{kpi.label}</div>
            <div style={{ fontSize: 26, fontWeight: 700, color: kpi.accent }}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {members.length === 0 ? (
        <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Nenhum membro na equipe.</p>
      ) : (
        <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto auto auto", gap: 12, padding: "8px 16px", background: "var(--color-border)", fontSize: 11, fontWeight: 600, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            <span>Advogado</span>
            <span>Horas pendentes</span>
            <span>Aprovado esta semana</span>
            <span>Última submissão</span>
            <span></span>
          </div>
          {members.map(m => (
            <div key={m.id} style={{ display: "grid", gridTemplateColumns: "1fr auto auto auto auto", gap: 12, padding: "12px 16px", borderBottom: "1px solid var(--color-border)", alignItems: "center" }}>
              <div>
                <div style={{ fontWeight: 500 }}>{m.name}</div>
                <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{m.email}</div>
              </div>
              <span style={{ fontSize: 13, color: m.pendingSeconds > 0 ? "#d97706" : "var(--color-text-secondary)" }}>
                {formatHours(m.pendingSeconds)} {m.pendingCount > 0 && `(${m.pendingCount})`}
              </span>
              <span style={{ fontSize: 13, color: m.approvedSecondsThisWeek > 0 ? "#16a34a" : "var(--color-text-secondary)" }}>
                {formatHours(m.approvedSecondsThisWeek)}
              </span>
              <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                {m.lastSubmittedAt ? new Date(m.lastSubmittedAt).toLocaleDateString("pt-BR") : "—"}
              </span>
              <button onClick={() => onDrilldown(m)} style={{ background: "var(--color-border)", fontSize: 12 }}>
                Ver detalhes
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Lawyer drilldown ──────────────────────────────────────────────────────────

function heatColor(seconds: number, max: number): string {
  if (seconds === 0) return "var(--color-border)";
  const ratio = Math.min(seconds / max, 1);
  const l = Math.round(96 - ratio * 56);
  return `hsl(220, 70%, ${l}%)`;
}

const FLAG_LABELS: Record<string, string> = {
  session_over_6h_no_idle: "⚠️ Sessão >6h sem idle",
  day_over_12h: "⚠️ Dia com >12h registradas",
  periodic_input_pattern: "⚠️ Padrão periódico de input",
  no_description: "ℹ️ Sem descrição",
};

function InconsistencyBadges({ flags }: { flags: string[] }) {
  if (flags.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
      {flags.map(f => (
        <span key={f} title={FLAG_LABELS[f] ?? f} style={{ fontSize: 10, background: "#fff3cd", color: "#856404", border: "1px solid #ffc107", borderRadius: 4, padding: "1px 5px" }}>
          {FLAG_LABELS[f] ?? f}
        </span>
      ))}
    </div>
  );
}

function LawyerDrilldown({ member, onBack }: { member: ApiTeamMember; onBack: () => void }) {
  const { api } = useAuth();
  const [anchor, setAnchor] = useState(() => new Date());
  const [entries, setEntries] = useState<ApiEntry[]>([]);
  const [flags, setFlags] = useState<{ id: string; startedAt: string; inconsistencyFlags: string[] }[]>([]);
  const [loading, setLoading] = useState(false);

  const monthKey = `${anchor.getFullYear()}-${anchor.getMonth()}`;
  const range = useMemo(() => getMonthRange(anchor), [monthKey]); // eslint-disable-line

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.getTeamMemberEntries(member.id, range.from, range.to),
      api.getTeamMemberFlags(member.id, range.from, range.to),
    ]).then(([e, f]) => { setEntries(e); setFlags(f); })
      .finally(() => setLoading(false));
  }, [api, member.id, monthKey]); // eslint-disable-line

  // Build flag map keyed by day for heatmap badges
  const flagsByDay = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const f of flags) {
      const day = formatIso(new Date(f.startedAt));
      m.set(day, [...(m.get(day) ?? []), ...f.inconsistencyFlags]);
    }
    return m;
  }, [flags]);

  // Build day totals for heatmap
  const dayMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of entries) {
      const k = formatIso(new Date(e.startedAt));
      m.set(k, (m.get(k) ?? 0) + e.billableSeconds);
    }
    return m;
  }, [entries]);

  const monthLabel = anchor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const firstDay = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const daysInMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  const startOffset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
  const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

  const allDays = Array.from({ length: daysInMonth }, (_, i) => {
    const d = new Date(anchor.getFullYear(), anchor.getMonth(), i + 1);
    return { date: formatIso(d), seconds: dayMap.get(formatIso(d)) ?? 0 };
  });
  const maxSeconds = Math.max(...allDays.map(d => d.seconds), 1);
  const totalSeconds = allDays.reduce((s, d) => s + d.seconds, 0);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <button onClick={onBack} style={{ background: "var(--color-border)", fontSize: 13 }}>← Voltar</button>
        <div>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{member.name}</div>
          <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{member.email}</div>
        </div>
        <span style={{ marginLeft: "auto", fontSize: 13, color: "var(--color-text-secondary)" }}>
          Total no mês: <strong>{formatHours(totalSeconds)}</strong>
        </span>
      </div>

      {/* Heatmap */}
      <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", padding: 16, marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 12 }}>
          <button onClick={() => setAnchor(d => shiftMonth(d, -1))} style={{ background: "var(--color-border)", padding: "2px 10px" }}>←</button>
          <span style={{ fontWeight: 600, textTransform: "capitalize" }}>{monthLabel}</span>
          <button onClick={() => setAnchor(d => shiftMonth(d, 1))} style={{ background: "var(--color-border)", padding: "2px 10px" }}>→</button>
        </div>
        {loading ? (
          <p style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>Carregando…</p>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3, marginBottom: 4 }}>
              {WEEKDAYS.map(d => (
                <div key={d} style={{ textAlign: "center", fontSize: 10, fontWeight: 600, color: "var(--color-text-secondary)" }}>{d}</div>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3 }}>
              {Array.from({ length: startOffset }).map((_, i) => <div key={`p${i}`} />)}
              {allDays.map(({ date, seconds }) => {
                const dayFlags = flagsByDay.get(date) ?? [];
                return (
                  <div key={date} title={[
                    seconds > 0 ? `${date}: ${formatHours(seconds)}` : date,
                    ...dayFlags.map(f => FLAG_LABELS[f] ?? f),
                  ].join("\n")} style={{
                    aspectRatio: "1", borderRadius: 4,
                    background: dayFlags.length > 0 ? "#fff3cd" : heatColor(seconds, maxSeconds),
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 10,
                    color: seconds > maxSeconds * 0.6 && dayFlags.length === 0 ? "#fff" : "#374151",
                    outline: dayFlags.length > 0 ? "2px solid #ffc107" : "none",
                  }}>
                    {parseInt(date.split("-")[2]!, 10)}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Entries list */}
      {!loading && entries.length > 0 && (
        <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "90px 1fr auto auto", gap: 12, padding: "8px 16px", background: "var(--color-border)", fontSize: 11, fontWeight: 600, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            <span>Horário</span><span>Aplicativo / Assunto</span><span>Tempo</span><span>Status</span>
          </div>
          {entries.map(e => {
            const start = new Date(e.startedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
            const end = new Date(e.endedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
            const dateStr = new Date(e.startedAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
            const entryDay = formatIso(new Date(e.startedAt));
            const entryFlags = [
              ...(flagsByDay.get(entryDay) ?? []),
              ...(!e.description ? ["no_description"] : []),
            ];
            return (
              <div key={e.id} style={{ display: "grid", gridTemplateColumns: "90px 1fr auto auto", gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--color-border)", alignItems: "flex-start" }}>
                <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{dateStr} {start}–{end}</span>
                <div>
                  <div style={{ fontWeight: 500, fontSize: 13 }}><BlurredText>{e.primaryProcess || "—"}</BlurredText></div>
                  {e.description && <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}><BlurredText>{e.description}</BlurredText></div>}
                  {!e.matterId && <span style={{ fontSize: 11, color: "#d97706", border: "1px solid #d97706", borderRadius: 3, padding: "1px 5px" }}>Sem assunto</span>}
                  <InconsistencyBadges flags={entryFlags} />
                </div>
                <span style={{ fontSize: 12, color: "var(--color-text-secondary)", whiteSpace: "nowrap" }}>{formatDuration(e.billableSeconds)}</span>
                <StatusBadge status={e.status as ApiSubmission["status"]} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Pending row ───────────────────────────────────────────────────────────────

function PendingRow({ sub, onResolved }: { sub: ApiSubmission; onResolved: () => void }) {
  const { api } = useAuth();
  const [rejectMode, setRejectMode] = useState(false);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    setLoading(true); setError(null);
    try { await api.approveSubmission(sub.id); onResolved(); }
    catch (err) { setError(err instanceof ApiError ? `Erro ${err.status}` : "Erro ao aprovar."); }
    finally { setLoading(false); }
  }

  async function reject() {
    if (!comment.trim()) return;
    setLoading(true); setError(null);
    try { await api.rejectSubmission(sub.id, comment.trim()); onResolved(); }
    catch (err) { setError(err instanceof ApiError ? `Erro ${err.status}` : "Erro ao rejeitar."); }
    finally { setLoading(false); }
  }

  return (
    <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--color-border)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 500, marginBottom: 2 }}>{sub.periodStart.slice(0, 10)} – {sub.periodEnd.slice(0, 10)}</div>
          <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
            <code style={{ background: "#f3f4f6", padding: "1px 4px", borderRadius: 3 }}>{sub.userId}</code>
            {" · "}{new Date(sub.submittedAt).toLocaleDateString("pt-BR")}
            {" · "}{formatDuration(sub.billableSeconds)} cobrável / {formatDuration(sub.totalSeconds)} total
          </div>
        </div>
        {!rejectMode && (
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={approve} disabled={loading} style={{ background: "var(--color-success)", color: "#fff", fontSize: 13 }}>{loading ? "…" : "Aprovar"}</button>
            <button onClick={() => setRejectMode(true)} disabled={loading} style={{ background: "var(--color-danger)", color: "#fff", fontSize: 13 }}>Rejeitar</button>
          </div>
        )}
      </div>
      {rejectMode && (
        <div style={{ marginTop: 10, display: "flex", gap: 8 }}>
          <textarea value={comment} onChange={e => setComment(e.target.value)} placeholder="Motivo (obrigatório)" rows={2} style={{ flex: 1, fontSize: 13, resize: "vertical" }} autoFocus />
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <button onClick={reject} disabled={loading || !comment.trim()} style={{ background: "var(--color-danger)", color: "#fff", fontSize: 13 }}>{loading ? "…" : "Confirmar"}</button>
            <button onClick={() => { setRejectMode(false); setComment(""); }} style={{ background: "var(--color-border)", fontSize: 13 }}>Cancelar</button>
          </div>
        </div>
      )}
      {error && <p style={{ color: "var(--color-danger)", fontSize: 12, marginTop: 6 }}>{error}</p>}
    </div>
  );
}

// ── Approved row ──────────────────────────────────────────────────────────────

function ApprovedRow({ sub, onExported }: { sub: ApiSubmission; onExported: () => void }) {
  const { api } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleExport() {
    setLoading(true); setError(null);
    try {
      const result = await api.exportSubmission(sub.id);
      const filename = `timesheet_${result.submission.periodStart.slice(0, 10)}_${result.submission.periodEnd.slice(0, 10)}.csv`;
      downloadCsv(filename, buildSubmissionCsv(result.submission, result.entries));
      onExported();
    } catch (err) { setError(err instanceof ApiError ? `Erro ${err.status}` : "Erro ao exportar."); }
    finally { setLoading(false); }
  }

  const isExported = sub.status === "EXPORTED";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "14px 16px", borderBottom: "1px solid var(--color-border)" }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 500, marginBottom: 2 }}>{sub.periodStart.slice(0, 10)} – {sub.periodEnd.slice(0, 10)}</div>
        <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
          <code style={{ background: "#f3f4f6", padding: "1px 4px", borderRadius: 3 }}>{sub.userId}</code>
          {" · "}{formatDuration(sub.billableSeconds)} cobrável
          {isExported && sub.exportedAt && ` · Exportado em ${new Date(sub.exportedAt).toLocaleDateString("pt-BR")}`}
        </div>
      </div>
      <StatusBadge status={sub.status} />
      {!isExported && (
        <button onClick={handleExport} disabled={loading} style={{ background: "var(--color-primary)", color: "#fff", fontSize: 13 }}>
          {loading ? "…" : "Exportar CSV"}
        </button>
      )}
      {error && <span style={{ color: "var(--color-danger)", fontSize: 12 }}>{error}</span>}
    </div>
  );
}

// ── Panel ─────────────────────────────────────────────────────────────────────

export function ManagerPanel() {
  const { api } = useAuth();
  const [tab, setTab] = useState<Tab>("overview");
  const [drilldownMember, setDrilldownMember] = useState<ApiTeamMember | null>(null);
  const [pending, setPending] = useState<ApiSubmission[]>([]);
  const [approved, setApproved] = useState<ApiSubmission[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchLoading, setBatchLoading] = useState(false);

  const loadPending = useCallback(async () => {
    setLoading(true);
    setSelected(new Set());
    try { setPending(await api.getTeamSubmissions()); }
    finally { setLoading(false); }
  }, [api]);

  async function batchApprove() {
    if (selected.size === 0) return;
    setBatchLoading(true);
    try {
      await api.batchApproveSubmissions([...selected]);
      await loadPending();
    } finally { setBatchLoading(false); }
  }

  function toggleSelect(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }

  function toggleAll() {
    setSelected(prev => prev.size === pending.length ? new Set() : new Set(pending.map(s => s.id)));
  }

  const loadApproved = useCallback(async () => {
    setLoading(true);
    try {
      const allPending = await api.getTeamSubmissions();
      const memberIds = [...new Set([...allPending.map(s => s.userId), ...approved.map(s => s.userId)])];
      const results = await Promise.all(memberIds.map(uid => api.getTeamApprovedSubmissions(uid)));
      const all = results.flat().filter(s => s.status === "APPROVED" || s.status === "EXPORTED");
      all.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      setApproved(all);
    } finally {
      setLoading(false);
    }
  }, [api, approved]);

  useEffect(() => { if (tab === "pending") loadPending(); }, [tab, loadPending]);
  useEffect(() => { if (tab === "approved") loadApproved(); }, [tab]); // eslint-disable-line

  if (drilldownMember) {
    return (
      <div style={{ maxWidth: 900, margin: "0 auto" }}>
        <LawyerDrilldown member={drilldownMember} onBack={() => setDrilldownMember(null)} />
      </div>
    );
  }

  const tabStyle = (t: Tab): React.CSSProperties => ({
    padding: "6px 16px", border: "1px solid var(--color-border)", borderRadius: "var(--radius)",
    background: tab === t ? "var(--color-primary)" : "var(--color-surface)",
    color: tab === t ? "#fff" : "var(--color-text)",
    fontWeight: tab === t ? 600 : 400, cursor: "pointer",
  });

  return (
    <div style={{ maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700 }}>Painel da Equipe</h2>
        <div style={{ display: "flex", gap: 8 }}>
          {tab === "pending" && selected.size > 0 && (
            <button onClick={batchApprove} disabled={batchLoading}
              style={{ background: "var(--color-success)", color: "#fff", fontSize: 13, fontWeight: 600 }}>
              {batchLoading ? "Aprovando…" : `Aprovar selecionados (${selected.size})`}
            </button>
          )}
          {(tab === "pending" || tab === "approved") && (
            <button onClick={tab === "pending" ? loadPending : loadApproved} disabled={loading} style={{ background: "var(--color-border)", fontSize: 13 }}>
              {loading ? "Carregando…" : "Atualizar"}
            </button>
          )}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        <button style={tabStyle("overview")} onClick={() => setTab("overview")}>Visão Geral</button>
        <button style={tabStyle("pending")} onClick={() => setTab("pending")}>
          Pendentes {pending.length > 0 && `(${pending.length})`}
        </button>
        <button style={tabStyle("approved")} onClick={() => setTab("approved")}>Aprovados / Exportados</button>
        <button style={tabStyle("matters")} onClick={() => setTab("matters")}>Por Matter</button>
      </div>

      <div style={{ background: tab !== "overview" ? "var(--color-surface)" : "transparent", borderRadius: "var(--radius)", boxShadow: tab !== "overview" ? "var(--shadow)" : "none", overflow: "hidden" }}>
        {tab === "overview" && <TeamOverview onDrilldown={m => { setDrilldownMember(m); }} />}

        {tab === "pending" && (
          loading && pending.length === 0
            ? <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Carregando…</p>
            : pending.length === 0
              ? <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Nenhuma submissão pendente.</p>
              : (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px", background: "var(--color-border)", fontSize: 12, fontWeight: 600, color: "var(--color-text-secondary)" }}>
                    <input type="checkbox" checked={selected.size === pending.length} onChange={toggleAll} />
                    <span>Selecionar todos ({pending.length})</span>
                  </div>
                  {pending.map(sub => (
                    <div key={sub.id} style={{ display: "flex", alignItems: "flex-start", gap: 12, paddingLeft: 16 }}>
                      <input type="checkbox" checked={selected.has(sub.id)} onChange={() => toggleSelect(sub.id)} style={{ marginTop: 18, flexShrink: 0 }} />
                      <div style={{ flex: 1 }}>
                        <PendingRow sub={sub} onResolved={loadPending} />
                      </div>
                    </div>
                  ))}
                </>
              )
        )}

        {tab === "approved" && (
          loading && approved.length === 0
            ? <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Carregando…</p>
            : approved.length === 0
              ? <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Nenhuma submissão aprovada.</p>
              : approved.map(sub => <ApprovedRow key={sub.id} sub={sub} onExported={loadApproved} />)
        )}

        {tab === "matters" && <TeamMatterView />}
      </div>
    </div>
  );
}

// ── Tela 3: Visão por matter ──────────────────────────────────────────────────

function TeamMatterView() {
  const { api } = useAuth();
  const [matters, setMatters] = useState<ApiMatterSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [range, setRange] = useState(() => getMonthRange(new Date()));

  useEffect(() => {
    setLoading(true);
    api.getTeamMatters(range.from, range.to).then(setMatters).finally(() => setLoading(false));
  }, [api, range.from.toISOString(), range.to.toISOString()]); // eslint-disable-line

  const totalH = matters.reduce((s, m) => s + m.totalSeconds, 0);
  const billableH = matters.reduce((s, m) => s + m.billableSeconds, 0);

  return (
    <div style={{ padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => setRange(r => getMonthRange(shiftMonth(r.from, -1)))} style={{ padding: "4px 10px", fontSize: 13 }}>‹</button>
          <span style={{ fontSize: 14, fontWeight: 500 }}>
            {range.from.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
          </span>
          <button onClick={() => setRange(r => getMonthRange(shiftMonth(r.from, 1)))} style={{ padding: "4px 10px", fontSize: 13 }}>›</button>
        </div>
        <div style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
          {formatHours(totalH)} total · {formatHours(billableH)} faturável
        </div>
      </div>

      {loading && <p style={{ textAlign: "center", padding: 32, color: "var(--color-text-secondary)" }}>Carregando…</p>}
      {!loading && matters.length === 0 && <p style={{ textAlign: "center", padding: 32, color: "var(--color-text-secondary)" }}>Nenhum dado no período.</p>}

      {!loading && matters.map((m) => (
        <div key={m.matterId} style={{ borderBottom: "1px solid var(--color-border)", padding: "12px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
            <div>
              <span style={{ fontSize: 13, color: "var(--color-text-secondary)", marginRight: 6 }}>{m.clientName} ›</span>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{m.matterName}</span>
            </div>
            <div style={{ textAlign: "right", flexShrink: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{formatHours(m.totalSeconds)}</div>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>{formatHours(m.billableSeconds)} fat.</div>
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {m.lawyers.map((l) => (
              <span key={l.userId} style={{ fontSize: 12, background: "#eff6ff", color: "#1d4ed8", borderRadius: 4, padding: "2px 8px" }}>
                {l.name} · {formatHours(l.seconds)}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
