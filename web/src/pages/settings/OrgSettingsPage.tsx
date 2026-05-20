import { useEffect, useState } from "react";
import { useAuth } from "../../ctx/AuthContext.js";
import type { ApiOrgSettings } from "../../lib/api.js";

export function OrgSettingsPage() {
  const { api } = useAuth();
  const [settings, setSettings] = useState<ApiOrgSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getOrgSettings().then(setSettings).catch(() => setError("Sem permissão ou configuração não encontrada."));
  }, [api]);

  async function handleSave() {
    if (!settings) return;
    setSaving(true); setError(null); setSaved(false);
    try {
      const updated = await api.updateOrgSettings(settings);
      setSettings(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError("Falha ao salvar configurações.");
    } finally { setSaving(false); }
  }

  if (!settings && !error) return <p style={{ textAlign: "center", padding: 40, color: "var(--color-text-secondary)" }}>Carregando…</p>;
  if (error && !settings) return <p style={{ textAlign: "center", padding: 40, color: "#dc2626" }}>{error}</p>;

  return (
    <div style={{ maxWidth: 560 }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 24 }}>Configurações da Firma</h1>

      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <SettingToggle
          label="Lawyers podem criar matters"
          description="Se desativado, apenas managers e admins criam novos matters."
          value={settings!.lawyersCanCreateMatters}
          onChange={(v) => setSettings((s) => s && ({ ...s, lawyersCanCreateMatters: v }))}
        />
        <SettingToggle
          label="Exigir input na janela ativa"
          description="Só conta como ativo se houve input de teclado/mouse na janela durante o período."
          value={settings!.requireInputInActiveWindow}
          onChange={(v) => setSettings((s) => s && ({ ...s, requireInputInActiveWindow: v }))}
        />
        <SettingToggle
          label="Análise de densidade de input"
          description="Detecta padrão periódico de input (possível mouse jiggler)."
          value={settings!.inputDensityEnabled}
          onChange={(v) => setSettings((s) => s && ({ ...s, inputDensityEnabled: v }))}
        />
        <div>
          <label style={{ display: "block", fontWeight: 500, marginBottom: 4, fontSize: 14 }}>
            Threshold de ociosidade (segundos)
          </label>
          <p style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 8 }}>
            Inatividade acima desse valor é considerada idle. Não pode ser menor que o floor.
          </p>
          <input
            type="number" min={settings!.idleThresholdMin} max={3600}
            value={settings!.idleThresholdSeconds}
            onChange={(e) => setSettings((s) => s && ({ ...s, idleThresholdSeconds: Number(e.target.value) }))}
            style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius)", padding: "8px 12px", fontSize: 14, width: 120 }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontWeight: 500, marginBottom: 4, fontSize: 14 }}>
            Floor mínimo de idle (segundos)
          </label>
          <p style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 8 }}>
            Threshold não pode ser configurado abaixo desse valor. Mínimo absoluto: 60s.
          </p>
          <input
            type="number" min={60} max={3600}
            value={settings!.idleThresholdMin}
            onChange={(e) => setSettings((s) => s && ({ ...s, idleThresholdMin: Number(e.target.value) }))}
            style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius)", padding: "8px 12px", fontSize: 14, width: 120 }}
          />
        </div>
      </div>

      {error && <p style={{ color: "#dc2626", fontSize: 13, marginTop: 16 }}>{error}</p>}

      <button onClick={handleSave} disabled={saving}
        style={{ marginTop: 28, background: "var(--color-primary)", color: "#fff", border: "none", borderRadius: "var(--radius)", padding: "10px 24px", cursor: saving ? "not-allowed" : "pointer", fontSize: 14, fontWeight: 600, opacity: saving ? 0.7 : 1 }}>
        {saving ? "Salvando…" : saved ? "Salvo ✓" : "Salvar"}
      </button>
    </div>
  );
}

function SettingToggle({ label, description, value, onChange }: {
  label: string; description: string; value: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <label style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, cursor: "pointer" }}>
      <div>
        <div style={{ fontWeight: 500, fontSize: 14 }}>{label}</div>
        <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginTop: 2 }}>{description}</div>
      </div>
      <div onClick={() => onChange(!value)}
        style={{ width: 44, height: 24, borderRadius: 12, background: value ? "var(--color-primary)" : "#d1d5db", position: "relative", flexShrink: 0, cursor: "pointer", transition: "background 0.15s" }}>
        <div style={{ width: 18, height: 18, borderRadius: "50%", background: "#fff", position: "absolute", top: 3, left: value ? 23 : 3, transition: "left 0.15s" }} />
      </div>
    </label>
  );
}
