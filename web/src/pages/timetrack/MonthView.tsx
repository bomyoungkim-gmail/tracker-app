import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../ctx/AuthContext.js";
import { formatIso, getMonthRange, shiftMonth } from "../../lib/period.js";
import { formatHours } from "../../lib/time-format.js";

interface DayData {
  date: string; // YYYY-MM-DD
  seconds: number;
}

function heatColor(seconds: number, max: number): string {
  if (seconds === 0) return "var(--color-border)";
  const ratio = Math.min(seconds / max, 1);
  // blue scale: low = light, high = saturated
  const l = Math.round(96 - ratio * 56); // 96% → 40%
  return `hsl(220, 70%, ${l}%)`;
}

export function MonthView() {
  const { api } = useAuth();
  const [anchor, setAnchor] = useState(() => new Date());
  const [days, setDays] = useState<DayData[]>([]);
  const [loading, setLoading] = useState(false);

  const monthKey = `${anchor.getFullYear()}-${anchor.getMonth()}`;
  const range = useMemo(() => getMonthRange(anchor), [monthKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const entries = await api.getEntries({ from: range.from, to: range.to });
      const map = new Map<string, number>();
      for (const e of entries) {
        const key = formatIso(new Date(e.startedAt));
        map.set(key, (map.get(key) ?? 0) + e.billableSeconds);
      }
      const result: DayData[] = [];
      const cur = new Date(range.from);
      while (cur <= range.to) {
        const key = formatIso(cur);
        result.push({ date: key, seconds: map.get(key) ?? 0 });
        cur.setDate(cur.getDate() + 1);
      }
      setDays(result);
    } finally {
      setLoading(false);
    }
  }, [api, monthKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const maxSeconds = Math.max(...days.map(d => d.seconds), 1);
  const totalSeconds = days.reduce((s, d) => s + d.seconds, 0);
  const activeDays = days.filter(d => d.seconds > 0).length;

  const monthLabel = anchor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  // Build calendar grid — start on Monday
  const firstDay = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const startOffset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1; // days of padding before 1st
  const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 20 }}>
        <button onClick={() => setAnchor(d => shiftMonth(d, -1))} style={{ background: "var(--color-border)" }}>←</button>
        <h2 style={{ flex: 1, textAlign: "center", fontSize: 16, textTransform: "capitalize" }}>{monthLabel}</h2>
        <button onClick={() => setAnchor(d => shiftMonth(d, 1))} style={{ background: "var(--color-border)" }}>→</button>
        <button onClick={() => setAnchor(new Date())} style={{ background: "var(--color-border)", fontSize: 12 }}>Mês atual</button>
      </div>

      {!loading && days.length > 0 && (
        <div style={{ display: "flex", gap: 24, marginBottom: 20 }}>
          <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", padding: "12px 20px", flex: 1, boxShadow: "var(--shadow)" }}>
            <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 4 }}>Total no mês</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{formatHours(totalSeconds)}</div>
          </div>
          <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", padding: "12px 20px", flex: 1, boxShadow: "var(--shadow)" }}>
            <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 4 }}>Dias ativos</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{activeDays}</div>
          </div>
          <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", padding: "12px 20px", flex: 1, boxShadow: "var(--shadow)" }}>
            <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 4 }}>Média por dia ativo</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>
              {activeDays > 0 ? formatHours(Math.round(totalSeconds / activeDays)) : "—"}
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <p style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>Carregando…</p>
      ) : (
        <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", padding: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 8 }}>
            {WEEKDAYS.map(d => (
              <div key={d} style={{ textAlign: "center", fontSize: 11, fontWeight: 600, color: "var(--color-text-secondary)", textTransform: "uppercase" }}>
                {d}
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
            {Array.from({ length: startOffset }).map((_, i) => (
              <div key={`pad-${i}`} />
            ))}
            {days.map(({ date, seconds }) => {
              const dayNum = parseInt(date.split("-")[2]!, 10);
              const isToday = date === formatIso(new Date());
              return (
                <div
                  key={date}
                  title={seconds > 0 ? `${date}: ${formatHours(seconds)}` : date}
                  style={{
                    aspectRatio: "1",
                    borderRadius: 6,
                    background: heatColor(seconds, maxSeconds),
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 12,
                    fontWeight: isToday ? 700 : 400,
                    color: seconds > maxSeconds * 0.6 ? "#fff" : "inherit",
                    outline: isToday ? "2px solid var(--color-primary)" : "none",
                    cursor: "default",
                  }}
                >
                  <span>{dayNum}</span>
                  {seconds > 0 && (
                    <span style={{ fontSize: 9, opacity: 0.8 }}>{formatHours(seconds)}</span>
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 16, fontSize: 11, color: "var(--color-text-secondary)" }}>
            <span>Menos</span>
            {[0, 0.2, 0.4, 0.6, 0.8, 1].map(r => (
              <div key={r} style={{ width: 14, height: 14, borderRadius: 3, background: heatColor(r * maxSeconds, maxSeconds) }} />
            ))}
            <span>Mais</span>
          </div>
        </div>
      )}
    </div>
  );
}
