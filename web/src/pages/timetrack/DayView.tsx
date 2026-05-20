import { useCallback, useEffect, useMemo, useState } from "react";
import type { ApiEntry } from "../../lib/api.js";
import { useAuth } from "../../ctx/AuthContext.js";
import { formatIso, getDayRange, shiftDay } from "../../lib/period.js";
import { formatDuration } from "../../lib/time-format.js";
import { EntryRow } from "../../components/EntryRow.js";

export function DayView() {
  const { api } = useAuth();
  const [current, setCurrent] = useState(() => new Date());
  const [entries, setEntries] = useState<ApiEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [merging, setMerging] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);

  const dateKey = formatIso(current);
  const range = useMemo(() => getDayRange(current), [dateKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setLoading(true);
    setSelected(new Set());
    try {
      const data = await api.getEntries({ from: range.from, to: range.to });
      setEntries(data.sort((a, b) => a.startedAt.localeCompare(b.startedAt)));
    } finally {
      setLoading(false);
    }
  }, [api, dateKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  function toggleSelect(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }

  async function handleMerge() {
    setMerging(true);
    try {
      const merged = await api.mergeEntries([...selected]);
      setEntries(prev =>
        [...prev.filter(e => !selected.has(e.id)), merged]
          .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
      );
      setSelected(new Set());
    } finally {
      setMerging(false);
    }
  }

  async function handleBulkBillable(isBillable: boolean) {
    setBulkLoading(true);
    try {
      await api.bulkSetBillable(dateKey, isBillable);
      await load();
    } finally { setBulkLoading(false); }
  }

  function handleSplit(originalId: string, parts: [ApiEntry, ApiEntry]) {
    setEntries(prev =>
      [...prev.filter(e => e.id !== originalId), ...parts]
        .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    );
  }

  const totalSeconds = entries.reduce((s, e) => s + e.billableSeconds, 0);
  const dateLabel = current.toLocaleDateString("pt-BR", {
    weekday: "long", year: "numeric", month: "long", day: "numeric"
  });

  return (
    <div style={{ maxWidth: 800, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 20 }}>
        <button onClick={() => setCurrent(d => shiftDay(d, -1))} style={{ background: "var(--color-border)" }}>←</button>
        <h2 style={{ flex: 1, textAlign: "center", fontSize: 16, textTransform: "capitalize" }}>{dateLabel}</h2>
        <button onClick={() => setCurrent(d => shiftDay(d, 1))} style={{ background: "var(--color-border)" }}>→</button>
        <button onClick={() => setCurrent(new Date())} style={{ background: "var(--color-border)", fontSize: 12 }}>Hoje</button>
      </div>

      {selected.size >= 2 && (
        <div style={{
          display: "flex", alignItems: "center", gap: 12, padding: "10px 16px",
          background: "#e8f0ff", borderRadius: "var(--radius)", marginBottom: 12,
          border: "1px solid #c5d3f8",
        }}>
          <span style={{ fontSize: 13, flex: 1 }}>{selected.size} entradas selecionadas</span>
          <button
            onClick={handleMerge}
            disabled={merging}
            style={{ background: "var(--color-primary)", color: "#fff", fontSize: 13 }}
          >
            {merging ? "Mesclando…" : "Mesclar selecionadas"}
          </button>
          <button onClick={() => setSelected(new Set())} style={{ background: "var(--color-border)", fontSize: 13 }}>
            Cancelar
          </button>
        </div>
      )}

      {loading ? (
        <p style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>Carregando…</p>
      ) : entries.length === 0 ? (
        <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Nenhuma entrada neste dia.</p>
      ) : (
        <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", overflow: "hidden" }}>
          <div style={{
            display: "grid", gridTemplateColumns: "32px 90px 1fr auto auto",
            gap: 12, padding: "8px 16px",
            background: "var(--color-border)", fontSize: 12, fontWeight: 600,
            color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em"
          }}>
            <span></span>
            <span>Horário</span><span>Aplicativo / Assunto</span><span>Tempo</span><span></span>
          </div>
          {entries.map(entry => (
            <EntryRow
              key={entry.id}
              entry={entry}
              selected={selected.has(entry.id)}
              onSelect={toggleSelect}
              onUpdated={updated => setEntries(prev => prev.map(e => e.id === updated.id ? updated : e))}
              onSplit={handleSplit}
            />
          ))}
          <div style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--color-border)" }}>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => handleBulkBillable(true)} disabled={bulkLoading} style={{ background: "var(--color-border)", fontSize: 12 }}>
                Dia todo faturável
              </button>
              <button onClick={() => handleBulkBillable(false)} disabled={bulkLoading} style={{ background: "var(--color-border)", fontSize: 12 }}>
                Dia todo não-faturável
              </button>
            </div>
            <div style={{ display: "flex", gap: 8, fontWeight: 600 }}>
              <span>Total:</span>
              <span>{formatDuration(totalSeconds)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
