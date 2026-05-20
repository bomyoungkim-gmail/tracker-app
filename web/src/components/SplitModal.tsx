import { useState } from "react";
import type { ApiEntry } from "../lib/api.js";
import { formatDuration } from "../lib/time-format.js";

interface Props {
  entry: ApiEntry;
  onConfirm: (splitAtSeconds: number) => void;
  onClose: () => void;
}

export function SplitModal({ entry, onConfirm, onClose }: Props) {
  const totalSeconds = Math.round(
    (new Date(entry.endedAt).getTime() - new Date(entry.startedAt).getTime()) / 1000
  );
  const [splitAt, setSplitAt] = useState(Math.floor(totalSeconds / 2));

  const timeA = new Date(new Date(entry.startedAt).getTime() + splitAt * 1000);
  const fmtA = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)",
      display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000,
    }} onClick={onClose}>
      <div style={{
        background: "var(--color-surface)", borderRadius: "var(--radius)",
        boxShadow: "var(--shadow)", padding: 28, minWidth: 360, maxWidth: 440,
      }} onClick={e => e.stopPropagation()}>
        <h3 style={{ marginBottom: 20, fontSize: 16 }}>Dividir entrada</h3>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 8 }}>
          <span>{fmtA(new Date(entry.startedAt))}</span>
          <span style={{ fontWeight: 600, color: "var(--color-primary)" }}>{fmtA(timeA)}</span>
          <span>{fmtA(new Date(entry.endedAt))}</span>
        </div>

        <input
          type="range" min={1} max={totalSeconds - 1} value={splitAt}
          onChange={e => setSplitAt(Number(e.target.value))}
          style={{ width: "100%", marginBottom: 16 }}
        />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 20 }}>
          <div style={{ background: "var(--color-bg)", borderRadius: 6, padding: "10px 12px", fontSize: 13 }}>
            <div style={{ color: "var(--color-text-secondary)", marginBottom: 4 }}>Parte A</div>
            <div style={{ fontWeight: 600 }}>{fmtA(new Date(entry.startedAt))} – {fmtA(timeA)}</div>
            <div style={{ color: "var(--color-text-secondary)" }}>{formatDuration(splitAt)}</div>
          </div>
          <div style={{ background: "var(--color-bg)", borderRadius: 6, padding: "10px 12px", fontSize: 13 }}>
            <div style={{ color: "var(--color-text-secondary)", marginBottom: 4 }}>Parte B</div>
            <div style={{ fontWeight: 600 }}>{fmtA(timeA)} – {fmtA(new Date(entry.endedAt))}</div>
            <div style={{ color: "var(--color-text-secondary)" }}>{formatDuration(totalSeconds - splitAt)}</div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{ background: "var(--color-border)", fontSize: 13 }}>Cancelar</button>
          <button
            onClick={() => onConfirm(splitAt)}
            style={{ background: "var(--color-primary)", color: "#fff", fontSize: 13 }}
          >
            Dividir
          </button>
        </div>
      </div>
    </div>
  );
}
