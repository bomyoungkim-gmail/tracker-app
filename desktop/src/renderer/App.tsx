import { useEffect, useState, useCallback, useRef } from "react";
import type { LocalMatter } from "../storage/db.js";
import type { DesktopEntry } from "../preload/index.js";

declare global {
  interface Window {
    tracker: {
      getMatters(): Promise<LocalMatter[]>;
      setMatter(id: string | null): Promise<void>;
      storeTokens(accessToken: string, refreshToken: string): Promise<void>;
      logout(): Promise<void>;
      quit(): Promise<void>;
      getTodayEntries(): Promise<DesktopEntry[]>;
      getUncategorizedEntries(): Promise<DesktopEntry[]>;
      updateEntry(id: string, data: Partial<{ matterId: string | null; description: string; isBillable: boolean }>): Promise<DesktopEntry>;
      onEventRecorded(cb: (data: { matterId: string | null; isIdle: boolean }) => void): void;
      onOpenMatterPicker(cb: () => void): void;
      onIdleReturn(cb: (data: { idleSeconds: number }) => void): void;
      onMatterArchived(cb: (matterId: string) => void): void;
      openWebPanel(): Promise<void>;
      dismissContinuousAlert(): Promise<void>;
      onAutoPaused(cb: () => void): void;
      onContinuousAlert(cb: () => void): void;
      onMacosPermissionRequired(cb: (permission: string) => void): void;
      onMatterSuggestion(cb: (data: { matterId: string; matterName: string; clientName: string }) => void): void;
      toggleIncognito(): Promise<boolean>;
      getIncognito(): Promise<boolean>;
      setCaptureAfterHours(value: boolean): Promise<void>;
    };
  }
}

// ─── Onboarding ─────────────────────────────────────────────────────────────

function getOnboardingDone(): boolean {
  return localStorage.getItem("onboarding_done") === "1";
}

function OnboardingWizard({ onDone }: { onDone: () => void }) {
  const [screen, setScreen] = useState<"lgpd" | "whitelist" | "blacklist" | "done">("lgpd");
  const [whitelist, setWhitelist] = useState<string[]>(SUGGESTED_WHITELIST);
  const [blacklist, setBlacklist] = useState<string[]>(["WhatsApp", "Slack", "Spotify"]);

  function toggleItem(list: string[], setList: (l: string[]) => void, item: string) {
    setList(list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
  }

  function finish() {
    localStorage.setItem("onboarding_done", "1");
    localStorage.setItem("apps_whitelist", JSON.stringify(whitelist));
    localStorage.setItem("apps_blacklist", JSON.stringify(blacklist));
    onDone();
  }

  async function handleReject() {
    await window.tracker.quit();
  }

  const base: React.CSSProperties = { fontFamily: "system-ui", padding: 28, minHeight: "100vh", background: "#f9fafb", display: "flex", flexDirection: "column" };
  const card: React.CSSProperties = { background: "#fff", borderRadius: 12, padding: 24, flex: 1, boxShadow: "0 1px 3px rgba(0,0,0,0.08)" };
  const btn = (primary: boolean): React.CSSProperties => ({
    padding: "10px 20px", borderRadius: 8, border: primary ? "none" : "1px solid #e5e7eb",
    background: primary ? "#1d4ed8" : "#fff", color: primary ? "#fff" : "#374151",
    fontSize: 14, fontWeight: primary ? 600 : 400, cursor: "pointer",
  });

  if (screen === "lgpd") {
    return (
      <div style={base}>
        <div style={card}>
          <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>Aviso de Privacidade</div>
          <div style={{ fontSize: 13, color: "#374151", lineHeight: 1.6, marginBottom: 20 }}>
            <p>O Lawrence Time Tracker captura, de forma contínua:</p>
            <ul style={{ paddingLeft: 20, margin: "8px 0" }}>
              <li>Nome do processo e da janela ativa</li>
              <li>Tempo de atividade e ociosidade</li>
              <li>Matter associado a cada sessão de trabalho</li>
            </ul>
            <p>Os dados são transmitidos ao servidor da sua organização e usados exclusivamente para geração de timesheets. Nenhum dado é vendido ou compartilhado com terceiros.</p>
            <p>Você pode solicitar exportação ou exclusão dos seus dados pelo painel web a qualquer momento.</p>
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <button style={btn(true)} onClick={() => setScreen("whitelist")}>Aceito — continuar</button>
            <button style={btn(false)} onClick={handleReject}>Recuso — encerrar</button>
          </div>
        </div>
      </div>
    );
  }

  if (screen === "whitelist") {
    return (
      <div style={base}>
        <div style={card}>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>Apps a rastrear</div>
          <div style={{ fontSize: 13, color: "#6b7280", marginBottom: 16 }}>Selecione quais aplicativos devem ser monitorados.</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
            {SUGGESTED_WHITELIST.map((app) => (
              <label key={app} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, cursor: "pointer" }}>
                <input type="checkbox" checked={whitelist.includes(app)} onChange={() => toggleItem(whitelist, setWhitelist, app)} />
                {app}
              </label>
            ))}
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <button style={btn(true)} onClick={() => setScreen("blacklist")}>Próximo</button>
            <button style={btn(false)} onClick={() => setScreen("blacklist")}>Pular</button>
          </div>
        </div>
      </div>
    );
  }

  if (screen === "blacklist") {
    return (
      <div style={base}>
        <div style={card}>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>Apps a ignorar</div>
          <div style={{ fontSize: 13, color: "#6b7280", marginBottom: 16 }}>Selecione aplicativos que NÃO devem ser monitorados.</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
            {SUGGESTED_BLACKLIST.map((app) => (
              <label key={app} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, cursor: "pointer" }}>
                <input type="checkbox" checked={blacklist.includes(app)} onChange={() => toggleItem(blacklist, setBlacklist, app)} />
                {app}
              </label>
            ))}
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <button style={btn(true)} onClick={() => setScreen("done")}>Próximo</button>
            <button style={btn(false)} onClick={() => setScreen("done")}>Pular</button>
          </div>
        </div>
      </div>
    );
  }

  // done
  return (
    <div style={base}>
      <div style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>✅</div>
        <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Tudo pronto!</div>
        <div style={{ fontSize: 14, color: "#6b7280", marginBottom: 24 }}>O Lawrence Time Tracker está configurado e já está capturando sua atividade.</div>
        <button style={btn(true)} onClick={finish}>Começar a usar</button>
      </div>
    </div>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function formatHM(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${m}min`;
}

function formatIdleTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return m > 0 ? `${m}min` : `${seconds}s`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// ─── Entry row ───────────────────────────────────────────────────────────────

function EntryRow({ entry, matters, onUpdate }: {
  entry: DesktopEntry;
  matters: LocalMatter[];
  onUpdate: (id: string, data: Partial<{ matterId: string | null }>) => void;
}) {
  const [editing, setEditing] = useState(false);
  const matter = matters.find((m) => m.id === entry.matterId);
  const label = matter ? `${matter.clientName} › ${matter.name}` : "Sem matter";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: "1px solid #f3f4f6", fontSize: 12 }}>
      <div style={{ color: "#9ca3af", minWidth: 80 }}>{formatTime(entry.startedAt)} – {formatTime(entry.endedAt)}</div>
      <div style={{ flex: 1, color: entry.matterId ? "#111827" : "#f59e0b" }}>{label}</div>
      <div style={{ color: "#6b7280", minWidth: 44, textAlign: "right" }}>{formatHM(entry.billableSeconds)}</div>
      {entry.status === "DRAFT" && (
        <button onClick={() => setEditing(true)} style={{ background: "none", border: "1px solid #e5e7eb", borderRadius: 4, padding: "2px 6px", fontSize: 11, cursor: "pointer", color: "#6b7280" }}>
          editar
        </button>
      )}
      {editing && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300 }}
          onClick={() => setEditing(false)}>
          <div style={{ background: "#fff", borderRadius: 10, padding: 20, width: 280 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontWeight: 600, marginBottom: 12, fontSize: 14 }}>Atribuir matter</div>
            <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
              <button onClick={() => { onUpdate(entry.id, { matterId: null }); setEditing(false); }}
                style={{ textAlign: "left", padding: "6px 8px", borderRadius: 6, border: "none", background: !entry.matterId ? "#eff6ff" : "transparent", fontSize: 13, cursor: "pointer" }}>
                Sem matter
              </button>
              {matters.map((m) => (
                <button key={m.id} onClick={() => { onUpdate(entry.id, { matterId: m.id }); setEditing(false); }}
                  style={{ textAlign: "left", padding: "6px 8px", borderRadius: 6, border: "none", background: m.id === entry.matterId ? "#eff6ff" : "transparent", fontSize: 13, cursor: "pointer" }}>
                  <span style={{ color: "#6b7280" }}>{m.clientName} › </span>{m.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Settings screen ─────────────────────────────────────────────────────────

type SettingsTab = "apps" | "privacy" | "notifications" | "account";
type NotifMode = "silent" | "normal" | "didactic";

const SUGGESTED_WHITELIST = ["Microsoft Word", "Microsoft Excel", "Google Chrome", "Adobe Acrobat", "Firefox", "Safari"];
const SUGGESTED_BLACKLIST = ["WhatsApp", "Slack", "Spotify", "Discord", "Telegram"];

function getList(key: string, fallback: string[]): string[] {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; } catch { return fallback; }
}

function SettingsScreen({ onClose, onLogout }: { onClose: () => void; onLogout: () => void }) {
  const [tab, setTab] = useState<SettingsTab>("apps");
  const [whitelist, setWhitelist] = useState<string[]>(() => getList("apps_whitelist", SUGGESTED_WHITELIST));
  const [blacklist, setBlacklist] = useState<string[]>(() => getList("apps_blacklist", ["WhatsApp", "Slack", "Spotify"]));
  const [newApp, setNewApp] = useState("");
  const [notifMode, setNotifMode] = useState<NotifMode>(() => (localStorage.getItem("notifications_mode") as NotifMode) ?? "normal");
  const [telemetry, setTelemetry] = useState(() => localStorage.getItem("telemetry_optin") !== "0");
  const [captureAfterHours, setCaptureAfterHours] = useState(() => localStorage.getItem("capture_after_hours") !== "0");

  function saveApps() {
    localStorage.setItem("apps_whitelist", JSON.stringify(whitelist));
    localStorage.setItem("apps_blacklist", JSON.stringify(blacklist));
  }

  function addToList(list: string[], setList: (l: string[]) => void) {
    const app = newApp.trim();
    if (!app || list.includes(app)) return;
    setList([...list, app]);
    setNewApp("");
  }

  function saveNotif(mode: NotifMode) {
    setNotifMode(mode);
    localStorage.setItem("notifications_mode", mode);
  }

  function saveTelemetry(v: boolean) {
    setTelemetry(v);
    localStorage.setItem("telemetry_optin", v ? "1" : "0");
  }

  const tabBtn = (t: SettingsTab): React.CSSProperties => ({
    padding: "6px 14px", border: "none", borderRadius: 6, cursor: "pointer",
    background: tab === t ? "#1d4ed8" : "#f3f4f6",
    color: tab === t ? "#fff" : "#374151", fontSize: 13, fontWeight: tab === t ? 600 : 400,
  });

  return (
    <div style={{ position: "fixed", inset: 0, background: "#f9fafb", zIndex: 500, fontFamily: "system-ui", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 20px", background: "#fff", borderBottom: "1px solid #e5e7eb" }}>
        <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "#6b7280" }}>←</button>
        <span style={{ fontWeight: 700, fontSize: 16 }}>Configurações</span>
      </div>

      <div style={{ display: "flex", gap: 6, padding: "12px 20px", background: "#fff", borderBottom: "1px solid #e5e7eb" }}>
        <button style={tabBtn("apps")} onClick={() => setTab("apps")}>Apps</button>
        <button style={tabBtn("privacy")} onClick={() => setTab("privacy")}>Privacidade</button>
        <button style={tabBtn("notifications")} onClick={() => setTab("notifications")}>Notificações</button>
        <button style={tabBtn("account")} onClick={() => setTab("account")}>Conta</button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
        {tab === "apps" && (
          <div>
            <Section title="Apps rastreados (whitelist)">
              {whitelist.map(app => (
                <AppRow key={app} name={app} onRemove={() => { setWhitelist(w => w.filter(a => a !== app)); }} />
              ))}
              <AddAppRow value={newApp} onChange={setNewApp} onAdd={() => addToList(whitelist, setWhitelist)} placeholder="Adicionar app à whitelist…" />
            </Section>
            <Section title="Apps ignorados (blacklist)">
              {blacklist.map(app => (
                <AppRow key={app} name={app} onRemove={() => { setBlacklist(b => b.filter(a => a !== app)); }} />
              ))}
              <AddAppRow value={newApp} onChange={setNewApp} onAdd={() => addToList(blacklist, setBlacklist)} placeholder="Adicionar app à blacklist…" />
            </Section>
            <button onClick={saveApps} style={{ marginTop: 8, background: "#1d4ed8", color: "#fff", border: "none", borderRadius: 8, padding: "8px 18px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              Salvar lista de apps
            </button>
          </div>
        )}

        {tab === "privacy" && (
          <div style={{ fontSize: 13, color: "#374151", lineHeight: 1.7 }}>
            <Section title="O que é capturado">
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                <li>Nome do processo ativo (ex: "winword.exe")</li>
                <li>Tempo de atividade e ociosidade (sem conteúdo do documento)</li>
                <li>Matter associado a cada sessão</li>
                <li>Título da janela ativa — <strong>criptografado</strong> em trânsito e em repouso</li>
              </ul>
            </Section>
            <Section title="O que NÃO é capturado">
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                <li>Conteúdo de documentos ou e-mails</li>
                <li>Screenshots ou gravações de tela</li>
                <li>Histórico de navegação</li>
                <li>Arquivos ou pastas do sistema</li>
              </ul>
            </Section>
            <p style={{ marginTop: 12, color: "#6b7280" }}>
              Para exportar ou excluir seus dados, acesse o painel web em <strong>Conta → Privacidade</strong>.
            </p>
          </div>
        )}

        {tab === "notifications" && (
          <Section title="Modo de notificações">
            {([
              ["silent", "Silencioso", "Apenas alertas críticos (ex: matter arquivado)."],
              ["normal", "Normal", "Alertas de ociosidade, 4h contínuas, matter arquivado."],
              ["didactic", "Didático", "Todas as notificações com dicas de uso."],
            ] as [NotifMode, string, string][]).map(([mode, label, desc]) => (
              <label key={mode} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 0", cursor: "pointer", borderBottom: "1px solid #f3f4f6" }}>
                <input type="radio" name="notif" value={mode} checked={notifMode === mode} onChange={() => saveNotif(mode)} style={{ marginTop: 2 }} />
                <div>
                  <div style={{ fontWeight: 500, fontSize: 14 }}>{label}</div>
                  <div style={{ fontSize: 12, color: "#6b7280" }}>{desc}</div>
                </div>
              </label>
            ))}
          </Section>
        )}

        {tab === "account" && (
          <div>
            <Section title="Captura de atividade">
              <label style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, cursor: "pointer" }}>
                <input type="checkbox" checked={captureAfterHours} onChange={e => {
                  setCaptureAfterHours(e.target.checked);
                  localStorage.setItem("capture_after_hours", e.target.checked ? "1" : "0");
                  window.tracker.setCaptureAfterHours(e.target.checked);
                }} style={{ marginTop: 2 }} />
                <div>
                  <div style={{ fontWeight: 500 }}>Capturar fora do horário comercial</div>
                  <div style={{ fontSize: 12, color: "#6b7280", marginTop: 2 }}>Quando desativado, o rastreamento para automaticamente fora do intervalo 08:00–20:00.</div>
                </div>
              </label>
            </Section>
            <Section title="Telemetria anônima">
              <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, cursor: "pointer" }}>
                <input type="checkbox" checked={telemetry} onChange={e => saveTelemetry(e.target.checked)} />
                <span>Enviar dados anônimos de uso para melhorar o produto (versão, plataforma, taxa de erros — sem dados de matter ou conteúdo).</span>
              </label>
            </Section>
            <Section title="Sessão">
              <button onClick={onLogout} style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: 8, padding: "8px 18px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                Sair da conta
              </button>
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 10 }}>{title}</div>
      {children}
    </div>
  );
}

function AppRow({ name, onRemove }: { name: string; onRemove: () => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #f3f4f6" }}>
      <span style={{ fontSize: 13 }}>{name}</span>
      <button onClick={onRemove} style={{ background: "none", border: "none", cursor: "pointer", color: "#dc2626", fontSize: 16 }}>×</button>
    </div>
  );
}

function AddAppRow({ value, onChange, onAdd, placeholder }: { value: string; onChange: (v: string) => void; onAdd: () => void; placeholder: string }) {
  return (
    <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
      <input value={value} onChange={e => onChange(e.target.value)} onKeyDown={e => e.key === "Enter" && onAdd()} placeholder={placeholder}
        style={{ flex: 1, padding: "6px 10px", border: "1px solid #e5e7eb", borderRadius: 6, fontSize: 13 }} />
      <button onClick={onAdd} style={{ background: "#1d4ed8", color: "#fff", border: "none", borderRadius: 6, padding: "6px 12px", fontSize: 13, cursor: "pointer" }}>+</button>
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────

export default function App() {
  const [onboardingDone, setOnboardingDone] = useState(getOnboardingDone());
  const [matters, setMatters] = useState<LocalMatter[]>([]);
  const [currentMatterId, setCurrentMatterId] = useState<string | null>(null);
  const [isIdle, setIsIdle] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [showPicker, setShowPicker] = useState(false);
  const [search, setSearch] = useState("");
  const [idleReturn, setIdleReturn] = useState<{ idleSeconds: number } | null>(null);
  const [todayEntries, setTodayEntries] = useState<DesktopEntry[]>([]);
  const [uncategorizedCount, setUncategorizedCount] = useState(0);
  const [archivedWarning, setArchivedWarning] = useState(false);
  const [showContinuousAlert, setShowContinuousAlert] = useState(false);
  const [autoPausedBanner, setAutoPausedBanner] = useState(false);
  const [macosPermission, setMacosPermission] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [matterSuggestion, setMatterSuggestion] = useState<{ matterId: string; matterName: string; clientName: string } | null>(null);
  const [incognito, setIncognito] = useState(false);

  const refreshEntries = useCallback(async () => {
    const [today, uncategorized] = await Promise.all([
      window.tracker.getTodayEntries(),
      window.tracker.getUncategorizedEntries(),
    ]);
    setTodayEntries(today);
    setUncategorizedCount(uncategorized.length);
  }, []);

  const currentMatter = matters.find((m) => m.id === currentMatterId) ?? null;

  useEffect(() => {
    window.tracker.getMatters().then(setMatters);
    refreshEntries();
    window.tracker.onEventRecorded((data) => {
      setCurrentMatterId(data.matterId);
      setIsIdle(data.isIdle);
    });
    window.tracker.onOpenMatterPicker(() => { setSearch(""); setShowPicker(true); });
    window.tracker.onIdleReturn((data) => setIdleReturn(data));
    window.tracker.onMatterArchived((id) => {
      setMatters((prev) => prev.filter((m) => m.id !== id));
      setCurrentMatterId((prev) => { if (prev === id) { setArchivedWarning(true); return null; } return prev; });
    });
    window.tracker.onContinuousAlert(() => setShowContinuousAlert(true));
    window.tracker.onAutoPaused(() => setAutoPausedBanner(true));
    window.tracker.onMacosPermissionRequired((p) => setMacosPermission(p));
    window.tracker.onMatterSuggestion((data) => setMatterSuggestion(data));
    window.tracker.getIncognito().then(setIncognito);
    const afterHours = localStorage.getItem("capture_after_hours") !== "0";
    window.tracker.setCaptureAfterHours(afterHours);
  }, [refreshEntries]);

  // Refresh entries every 5 minutes
  useEffect(() => {
    const id = setInterval(refreshEntries, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [refreshEntries]);

  // Live timer
  useEffect(() => {
    if (isIdle) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [isIdle]);

  const selectMatter = useCallback(async (id: string | null) => {
    setCurrentMatterId(id);
    setElapsed(0);
    setShowPicker(false);
    setSearch("");
    await window.tracker.setMatter(id);
  }, []);

  async function handleLogout() {
    await window.tracker.logout();
    setCurrentMatterId(null);
    setElapsed(0);
    setMatters([]);
  }

  function handleIdleChoice(choice: "continue" | "pause" | "break") {
    if (choice === "break") setElapsed(0);
    setIdleReturn(null);
  }

  const filteredMatters = matters.filter((m) => {
    const q = search.toLowerCase();
    return m.name.toLowerCase().includes(q) || m.clientName.toLowerCase().includes(q);
  });

  async function handleUpdateEntry(id: string, data: Partial<{ matterId: string | null }>) {
    await window.tracker.updateEntry(id, data);
    refreshEntries();
  }

  if (!onboardingDone) {
    return <OnboardingWizard onDone={() => setOnboardingDone(true)} />;
  }

  if (showSettings) {
    return <SettingsScreen onClose={() => setShowSettings(false)} onLogout={async () => { setShowSettings(false); await handleLogout(); }} />;
  }

  // Group today's entries by matter
  const grouped = todayEntries.reduce<Record<string, { label: string; entries: DesktopEntry[]; totalSeconds: number }>>((acc, e) => {
    const key = e.matterId ?? "__none__";
    if (!acc[key]) {
      const m = matters.find((m) => m.id === e.matterId);
      acc[key] = { label: m ? `${m.clientName} › ${m.name}` : "Sem matter", entries: [], totalSeconds: 0 };
    }
    acc[key].entries.push(e);
    acc[key].totalSeconds += e.billableSeconds;
    return acc;
  }, {});

  return (
    <div style={{ fontFamily: "system-ui", padding: 20, minHeight: "100vh", background: "#f9fafb" }}>
      <header style={{ marginBottom: 16, display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 2 }}>
            {currentMatter ? `${currentMatter.clientName} › ${currentMatter.name}` : "Sem matter — não categorizado"}
          </div>
          <div style={{ fontSize: 40, fontVariantNumeric: "tabular-nums", fontWeight: 700, color: isIdle ? "#9ca3af" : "#111827" }}>
            {formatDuration(elapsed)}
          </div>
          {isIdle && <div style={{ color: "#f59e0b", fontSize: 12, marginTop: 2 }}>🟡 Ocioso</div>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
          <button onClick={() => window.tracker.openWebPanel()} style={{ background: "#1d4ed8", color: "#fff", fontSize: 12, border: "none", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>
            Abrir painel web
          </button>
          <button onClick={async () => { const v = await window.tracker.toggleIncognito(); setIncognito(v); }}
            style={{ background: incognito ? "#7c3aed" : "transparent", color: incognito ? "#fff" : "#9ca3af", fontSize: 12, border: "1px solid #e5e7eb", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}
            title={incognito ? "Modo incógnito ativo — clique para desativar" : "Ativar modo incógnito"}>
            🕵️
          </button>
          <button onClick={() => setShowSettings(true)} style={{ background: "transparent", color: "#9ca3af", fontSize: 12, border: "1px solid #e5e7eb", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>
            ⚙️
          </button>
          <button onClick={handleLogout} style={{ background: "transparent", color: "#9ca3af", fontSize: 12, border: "1px solid #e5e7eb", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>
            Sair
          </button>
        </div>
      </header>

      {/* Archived matter warning */}
      {archivedWarning && (
        <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", borderRadius: 8, padding: "10px 14px", marginBottom: 12, fontSize: 13, color: "#92400e", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>⚠️ Matter atual foi arquivado. Selecione um novo matter.</span>
          <button onClick={() => setArchivedWarning(false)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "#92400e" }}>×</button>
        </div>
      )}

      {/* Uncategorized badge */}
      {uncategorizedCount > 0 && (
        <div style={{ background: "#fef3c7", border: "1px solid #fcd34d", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: 12, color: "#92400e" }}>
          ⚠️ {uncategorizedCount} entr{uncategorizedCount === 1 ? "y" : "ies"} sem matter — abra o painel web para categorizar.
        </div>
      )}

      <button
        onClick={() => { setSearch(""); setShowPicker(true); }}
        style={{ width: "100%", marginBottom: 14, background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, padding: "8px 12px", textAlign: "left", cursor: "pointer", fontSize: 13, color: "#374151" }}
      >
        {currentMatter ? `📌 ${currentMatter.name}` : "📌 Selecionar matter…"}
      </button>

      {/* Today's entries */}
      {Object.keys(grouped).length > 0 && (
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, padding: "12px 14px", marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#6b7280", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>Hoje</div>
          {Object.entries(grouped).map(([key, group]) => (
            <div key={key} style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 4 }}>
                <span>{group.label}</span>
                <span style={{ color: "#6b7280" }}>{formatHM(group.totalSeconds)}</span>
              </div>
              {group.entries.map((e) => (
                <EntryRow key={e.id} entry={e} matters={matters} onUpdate={handleUpdateEntry} />
              ))}
            </div>
          ))}
        </div>
      )}

      {todayEntries.length === 0 && (
        <div style={{ textAlign: "center", color: "#9ca3af", fontSize: 13, padding: "20px 0" }}>
          Nenhuma entry ainda hoje.
        </div>
      )}

      {/* Quick-switcher modal */}
      {showPicker && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "flex-start", justifyContent: "center", paddingTop: 60, zIndex: 100 }}
          onClick={() => setShowPicker(false)}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 16, width: 340, boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}
            onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar matter ou cliente…"
              style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 14, outline: "none", boxSizing: "border-box" }}
            />
            <div style={{ maxHeight: 280, overflowY: "auto", marginTop: 8 }}>
              <button onClick={() => selectMatter(null)} style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 12px", borderRadius: 6, fontSize: 13, background: !currentMatterId ? "#eff6ff" : "transparent", border: "none", cursor: "pointer", color: "#374151" }}>
                Sem matter (não categorizado)
              </button>
              {filteredMatters.map((m) => (
                <button key={m.id} onClick={() => selectMatter(m.id)}
                  style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 12px", borderRadius: 6, fontSize: 13, background: m.id === currentMatterId ? "#eff6ff" : "transparent", border: "none", cursor: "pointer", color: "#374151" }}>
                  <span style={{ color: "#6b7280", marginRight: 4 }}>{m.clientName} ›</span>
                  <span style={{ fontWeight: m.id === currentMatterId ? 600 : 400 }}>{m.name}</span>
                </button>
              ))}
              {filteredMatters.length === 0 && (
                <div style={{ padding: 12, textAlign: "center", color: "#9ca3af", fontSize: 13 }}>Nenhum matter encontrado</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Incognito banner */}
      {incognito && (
        <div style={{ background: "#ede9fe", border: "1px solid #a78bfa", borderRadius: 8, padding: "8px 14px", marginBottom: 12, fontSize: 12, color: "#5b21b6", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>🕵️ Modo incógnito ativo — processos e títulos de janela não são registrados.</span>
          <button onClick={async () => { const v = await window.tracker.toggleIncognito(); setIncognito(v); }}
            style={{ background: "none", border: "1px solid #a78bfa", borderRadius: 6, padding: "2px 8px", fontSize: 11, cursor: "pointer", color: "#5b21b6" }}>
            Desativar
          </button>
        </div>
      )}

      {/* Matter suggestion banner */}
      {matterSuggestion && !currentMatterId && (
        <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 8, padding: "10px 14px", marginBottom: 12, fontSize: 12, color: "#1e40af", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>💡 Trabalhando em <strong>{matterSuggestion.clientName} › {matterSuggestion.matterName}</strong>?</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={() => { selectMatter(matterSuggestion.matterId); setMatterSuggestion(null); }}
              style={{ background: "#1d4ed8", color: "#fff", border: "none", borderRadius: 6, padding: "4px 10px", fontSize: 11, cursor: "pointer", fontWeight: 600 }}>
              Sim, atribuir
            </button>
            <button onClick={() => setMatterSuggestion(null)}
              style={{ background: "none", border: "1px solid #bfdbfe", borderRadius: 6, padding: "4px 10px", fontSize: 11, cursor: "pointer", color: "#1e40af" }}>
              Ignorar
            </button>
          </div>
        </div>
      )}

      {/* macOS permission warning */}
      {macosPermission && (
        <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", borderRadius: 8, padding: "10px 14px", marginBottom: 12, fontSize: 12, color: "#92400e", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>⚠️ Permissão de gravação de tela não concedida — o rastreamento de janelas pode não funcionar. Acesse <strong>Preferências → Privacidade → Gravação de Tela</strong>.</span>
          <button onClick={() => setMacosPermission(null)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "#92400e", marginLeft: 8 }}>×</button>
        </div>
      )}

      {/* Auto-paused banner */}
      {autoPausedBanner && (
        <div style={{ background: "#fee2e2", border: "1px solid #fca5a5", borderRadius: 8, padding: "10px 14px", marginBottom: 12, fontSize: 12, color: "#991b1b", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>⏸ Pausado automaticamente após 10 min de ociosidade. Retorne para retomar.</span>
          <button onClick={() => setAutoPausedBanner(false)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "#991b1b", marginLeft: 8 }}>×</button>
        </div>
      )}

      {/* 4h continuous work alert */}
      {showContinuousAlert && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200 }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 24, width: 300, boxShadow: "0 20px 60px rgba(0,0,0,0.3)", textAlign: "center" }}>
            <div style={{ fontSize: 28, marginBottom: 8 }}>☕</div>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Hora de uma pausa!</div>
            <div style={{ fontSize: 13, color: "#6b7280", marginBottom: 20 }}>
              Você está trabalhando continuamente há mais de 4 horas. Considere fazer uma pausa.
            </div>
            <button onClick={() => { setShowContinuousAlert(false); window.tracker.dismissContinuousAlert(); }}
              style={{ padding: "10px 20px", borderRadius: 8, background: "#1d4ed8", color: "#fff", border: "none", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>
              Entendido
            </button>
          </div>
        </div>
      )}

      {/* Idle return popup */}
      {idleReturn && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200 }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 24, width: 320, boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Você voltou!</div>
            <div style={{ fontSize: 14, color: "#6b7280", marginBottom: 20 }}>
              Ocioso por <strong>{formatIdleTime(idleReturn.idleSeconds)}</strong>. O que fazer com esse tempo?
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button onClick={() => handleIdleChoice("continue")} style={{ padding: "10px 14px", borderRadius: 8, background: "#1d4ed8", color: "#fff", border: "none", cursor: "pointer", fontSize: 14, fontWeight: 500 }}>
                Contínuo — incluir tempo ocioso
              </button>
              <button onClick={() => handleIdleChoice("pause")} style={{ padding: "10px 14px", borderRadius: 8, background: "#f3f4f6", color: "#374151", border: "1px solid #e5e7eb", cursor: "pointer", fontSize: 14 }}>
                Marcar pausa — descartar tempo ocioso
              </button>
              <button onClick={() => handleIdleChoice("break")} style={{ padding: "10px 14px", borderRadius: 8, background: "#f3f4f6", color: "#374151", border: "1px solid #e5e7eb", cursor: "pointer", fontSize: 14 }}>
                Quebrar sessão — nova contagem
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
