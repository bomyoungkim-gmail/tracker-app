import { useCallback, useEffect, useState } from "react";
import type { ApiEntry, ApiMatter, ApiClient } from "../../lib/api.js";
import { useAuth } from "../../ctx/AuthContext.js";
import { formatDuration } from "../../lib/time-format.js";
import { EntryRow } from "../../components/EntryRow.js";

export function MatterView() {
  const { api } = useAuth();
  const [clients, setClients] = useState<ApiClient[]>([]);
  const [matters, setMatters] = useState<ApiMatter[]>([]);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedMatterId, setSelectedMatterId] = useState("");
  const [entries, setEntries] = useState<ApiEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.getClients().then(setClients);
  }, [api]);

  useEffect(() => {
    if (!selectedClientId) { setMatters([]); setSelectedMatterId(""); return; }
    api.getMatters(selectedClientId).then(setMatters);
    setSelectedMatterId("");
  }, [api, selectedClientId]);

  const load = useCallback(async () => {
    if (!selectedMatterId) { setEntries([]); return; }
    setLoading(true);
    try {
      const all = await api.getEntries({ from: new Date("2020-01-01"), to: new Date("2099-12-31") });
      setEntries(all.filter(e => e.matterId === selectedMatterId)
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt)));
    } finally {
      setLoading(false);
    }
  }, [api, selectedMatterId]);

  useEffect(() => { load(); }, [load]);

  const totalSeconds = entries.reduce((s, e) => s + e.billableSeconds, 0);
  const billableSeconds = entries.filter(e => e.isBillable).reduce((s, e) => s + e.billableSeconds, 0);

  const selectedMatter = matters.find(m => m.id === selectedMatterId);

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 20 }}>Vista por Matter</h2>

      <div style={{ display: "flex", gap: 12, marginBottom: 24 }}>
        <select
          value={selectedClientId}
          onChange={e => setSelectedClientId(e.target.value)}
          style={{ flex: 1, fontSize: 14, padding: "8px 10px", borderRadius: 6, border: "1px solid var(--color-border)" }}
        >
          <option value="">Selecionar cliente…</option>
          {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>

        <select
          value={selectedMatterId}
          onChange={e => setSelectedMatterId(e.target.value)}
          disabled={!selectedClientId || matters.length === 0}
          style={{ flex: 1, fontSize: 14, padding: "8px 10px", borderRadius: 6, border: "1px solid var(--color-border)" }}
        >
          <option value="">Selecionar matter…</option>
          {matters.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>

      {selectedMatter && !loading && (
        <div style={{ display: "flex", gap: 16, marginBottom: 20 }}>
          {[
            { label: "Total registrado", value: formatDuration(totalSeconds) },
            { label: "Cobrável", value: formatDuration(billableSeconds), accent: "var(--color-primary)" },
            { label: "Entradas", value: String(entries.length) },
          ].map(kpi => (
            <div key={kpi.label} style={{ flex: 1, background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", padding: "12px 16px" }}>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>{kpi.label}</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: kpi.accent ?? "inherit" }}>{kpi.value}</div>
            </div>
          ))}
        </div>
      )}

      {!selectedMatterId ? (
        <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 40 }}>
          Selecione um cliente e um matter para ver as entradas.
        </p>
      ) : loading ? (
        <p style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>Carregando…</p>
      ) : entries.length === 0 ? (
        <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Nenhuma entrada para este matter.</p>
      ) : (
        <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "32px 90px 1fr auto auto", gap: 12, padding: "8px 16px", background: "var(--color-border)", fontSize: 11, fontWeight: 600, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            <span></span><span>Data / Hora</span><span>Aplicativo</span><span>Tempo</span><span></span>
          </div>
          {entries.map(entry => (
            <EntryRow
              key={entry.id}
              entry={entry}
              onUpdated={updated => setEntries(prev => prev.map(e => e.id === updated.id ? updated : e))}
              onSplit={(originalId, parts) => setEntries(prev =>
                [...prev.filter(e => e.id !== originalId), ...parts].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
              )}
            />
          ))}
          <div style={{ padding: "12px 16px", display: "flex", justifyContent: "flex-end", gap: 8, borderTop: "1px solid var(--color-border)", fontWeight: 600 }}>
            <span>Total:</span>
            <span>{formatDuration(totalSeconds)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
