import { useState } from "react";
import type { ApiEntry } from "../lib/api.js";
import { useAuth } from "../ctx/AuthContext.js";
import { MatterPicker } from "./MatterPicker.js";
import { SplitModal } from "./SplitModal.js";
import { formatDuration } from "../lib/time-format.js";

interface Props {
  entry: ApiEntry;
  selected?: boolean;
  onSelect?: (id: string) => void;
  onUpdated: (updated: ApiEntry) => void;
  onSplit?: (original: string, parts: [ApiEntry, ApiEntry]) => void;
}

export function EntryRow({ entry, selected, onSelect, onUpdated, onSplit }: Props) {
  const { api } = useAuth();
  const [editing, setEditing] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [matterId, setMatterId] = useState<string | null>(entry.matterId);
  const [description, setDescription] = useState(entry.description ?? "");
  const [isBillable, setIsBillable] = useState(entry.isBillable);
  const [saving, setSaving] = useState(false);

  const isDraft = entry.status === "DRAFT";

  async function save() {
    setSaving(true);
    try {
      const updated = await api.updateEntry(entry.id, { matterId, description: description || null, isBillable });
      onUpdated(updated);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    setMatterId(entry.matterId);
    setDescription(entry.description ?? "");
    setIsBillable(entry.isBillable);
    setEditing(false);
  }

  async function handleSplit(splitAtSeconds: number) {
    setSplitting(false);
    const parts = await api.splitEntry(entry.id, splitAtSeconds);
    onSplit?.(entry.id, parts);
  }

  const startTime = new Date(entry.startedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const endTime = new Date(entry.endedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <div style={{
        display: "grid", gridTemplateColumns: "32px 90px 1fr auto auto", alignItems: "center",
        gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--color-border)",
        background: selected ? "#f0f4ff" : editing ? "#f8faff" : "var(--color-surface)",
      }}>
        <input
          type="checkbox"
          checked={!!selected}
          onChange={() => onSelect?.(entry.id)}
          disabled={!isDraft || !onSelect}
          style={{ cursor: isDraft && onSelect ? "pointer" : "default" }}
        />

        <span style={{ color: "var(--color-text-secondary)", fontSize: 13 }}>
          {startTime}–{endTime}
        </span>

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {editing ? (
            <>
              <MatterPicker value={matterId} onChange={setMatterId} disabled={!isDraft} />
              <input
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Descrição (opcional)"
                style={{ fontSize: 13 }}
              />
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                <input type="checkbox" checked={isBillable} onChange={e => setIsBillable(e.target.checked)} />
                Cobrável
              </label>
            </>
          ) : (
            <>
              <span style={{ fontWeight: 500 }}>{entry.primaryProcess || "—"}</span>
              <span style={{ fontSize: 12, color: entry.matterId ? "var(--color-primary)" : "var(--color-text-secondary)" }}>
                {entry.matterId ? "Assunto vinculado" : "Sem assunto"}
              </span>
              {entry.description && <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{entry.description}</span>}
            </>
          )}
        </div>

        <span style={{ fontSize: 13, color: "var(--color-text-secondary)", whiteSpace: "nowrap" }}>
          {formatDuration(entry.billableSeconds)}
        </span>

        {isDraft && (
          <div style={{ display: "flex", gap: 6 }}>
            {editing ? (
              <>
                <button onClick={save} disabled={saving} style={{ background: "var(--color-primary)", color: "#fff", fontSize: 12 }}>
                  {saving ? "…" : "Salvar"}
                </button>
                <button onClick={cancel} style={{ background: "var(--color-border)", fontSize: 12 }}>
                  Cancelar
                </button>
              </>
            ) : (
              <>
                <button onClick={() => setEditing(true)} style={{ background: "var(--color-border)", fontSize: 12 }}>
                  Editar
                </button>
                <button onClick={() => setSplitting(true)} style={{ background: "var(--color-border)", fontSize: 12 }} title="Dividir">
                  ÷
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {splitting && (
        <SplitModal entry={entry} onConfirm={handleSplit} onClose={() => setSplitting(false)} />
      )}
    </>
  );
}
