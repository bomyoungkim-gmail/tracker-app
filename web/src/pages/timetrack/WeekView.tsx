import { useCallback, useEffect, useMemo, useState } from "react";
import type { ApiEntry } from "../../lib/api.js";
import { useAuth } from "../../ctx/AuthContext.js";
import { formatIso, getWeekRange, shiftDay, shiftWeek } from "../../lib/period.js";
import { formatDuration, formatHours } from "../../lib/time-format.js";

const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export function WeekView() {
  const { api } = useAuth();
  const [anchor, setAnchor] = useState(() => new Date());
  const [entries, setEntries] = useState<ApiEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const weekKey = formatIso(anchor);
  const range = useMemo(() => getWeekRange(anchor), [weekKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getEntries({ from: range.from, to: range.to });
      setEntries(data);
    } finally {
      setLoading(false);
    }
  }, [api, weekKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const days = Array.from({ length: 7 }, (_, i) => shiftDay(range.from, i));

  function secondsForDay(day: Date): number {
    const iso = formatIso(day);
    return entries
      .filter(e => {
        const localDate = formatIso(new Date(e.startedAt));
        return localDate === iso;
      })
      .reduce((s, e) => s + e.billableSeconds, 0);
  }

  const totalSeconds = entries.reduce((s, e) => s + e.billableSeconds, 0);
  const maxSeconds = Math.max(...days.map(d => secondsForDay(d)), 1);

  const weekLabel = `${formatIso(range.from)} – ${formatIso(range.to)}`;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
        <button onClick={() => setAnchor(d => shiftWeek(d, -1))} style={{ background: "var(--color-border)" }}>←</button>
        <h2 style={{ flex: 1, textAlign: "center", fontSize: 16 }}>{weekLabel}</h2>
        <button onClick={() => setAnchor(d => shiftWeek(d, 1))} style={{ background: "var(--color-border)" }}>→</button>
        <button onClick={() => setAnchor(new Date())} style={{ background: "var(--color-border)", fontSize: 12 }}>Esta semana</button>
      </div>

      {loading ? (
        <p style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>Carregando…</p>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8, marginBottom: 24 }}>
            {days.map((day, i) => {
              const secs = secondsForDay(day);
              const pct = secs / maxSeconds;
              const isToday = formatIso(day) === formatIso(new Date());
              return (
                <div key={i} style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 4 }}>{DAYS[i]}</div>
                  <div style={{ fontSize: 12, color: isToday ? "var(--color-primary)" : "var(--color-text)", fontWeight: isToday ? 700 : 400, marginBottom: 6 }}>
                    {day.getDate()}
                  </div>
                  <div style={{ height: 80, background: "var(--color-border)", borderRadius: 4, position: "relative", overflow: "hidden" }}>
                    {secs > 0 && (
                      <div style={{
                        position: "absolute", bottom: 0, left: 0, right: 0,
                        height: `${Math.max(pct * 100, 4)}%`,
                        background: isToday ? "var(--color-primary)" : "#93c5fd",
                        borderRadius: 4,
                        transition: "height 0.3s"
                      }} />
                    )}
                  </div>
                  <div style={{ fontSize: 12, marginTop: 4, color: "var(--color-text-secondary)" }}>
                    {secs > 0 ? formatHours(secs) : "—"}
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ textAlign: "right", fontWeight: 600, fontSize: 15 }}>
            Total semana: {formatDuration(totalSeconds)}
          </div>
        </>
      )}
    </div>
  );
}
