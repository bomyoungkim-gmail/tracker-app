import { useEffect, useState } from "react";
import type { ApiClient, ApiMatter } from "../lib/api.js";
import { useAuth } from "../ctx/AuthContext.js";

interface Props {
  value: string | null;
  onChange: (matterId: string | null) => void;
  disabled?: boolean;
}

export function MatterPicker({ value, onChange, disabled }: Props) {
  const { api } = useAuth();
  const [clients, setClients] = useState<ApiClient[]>([]);
  const [matters, setMatters] = useState<Record<string, ApiMatter[]>>({});

  useEffect(() => {
    api.getClients().then(setClients).catch(() => {});
  }, [api]);

  useEffect(() => {
    for (const client of clients) {
      if (!matters[client.id]) {
        api.getMatters(client.id).then(ms => setMatters(prev => ({ ...prev, [client.id]: ms }))).catch(() => {});
      }
    }
  }, [api, clients, matters]);

  const options: Array<{ label: string; matterId: string }> = [];
  for (const client of clients) {
    for (const m of matters[client.id] ?? []) {
      if (m.active) options.push({ label: `${client.name} — ${m.name}`, matterId: m.id });
    }
  }

  return (
    <select
      value={value ?? ""}
      onChange={e => onChange(e.target.value || null)}
      disabled={disabled}
      style={{ fontSize: 13 }}
    >
      <option value="">Sem assunto</option>
      {options.map(o => (
        <option key={o.matterId} value={o.matterId}>{o.label}</option>
      ))}
    </select>
  );
}
