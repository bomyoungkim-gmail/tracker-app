import { useState } from "react";
import { useAuth } from "../../ctx/AuthContext.js";

export function PrivacyPage() {
  const { api, auth } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteInput, setDeleteInput] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function handleExport() {
    setExporting(true);
    try {
      const data = await api.exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `meus-dados-${auth?.user.email}.json`; a.click();
      URL.revokeObjectURL(url);
      setMessage({ type: "ok", text: "Dados exportados com sucesso." });
    } catch {
      setMessage({ type: "err", text: "Falha ao exportar dados." });
    } finally { setExporting(false); }
  }

  async function handleDelete() {
    if (deleteInput !== auth?.user.email) return;
    setDeleting(true);
    try {
      const result = await api.deleteMyData();
      setMessage({ type: "ok", text: result.note });
      setConfirmDelete(false);
    } catch {
      setMessage({ type: "err", text: "Falha ao apagar dados." });
    } finally { setDeleting(false); }
  }

  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>Privacidade e Dados</h1>
      <p style={{ color: "var(--color-text-secondary)", marginBottom: 32, fontSize: 14 }}>
        Seus direitos sob a LGPD (Lei nº 13.709/2018). Dados de tracking pertencem a você.
      </p>

      {message && (
        <div style={{ padding: "10px 14px", borderRadius: "var(--radius)", marginBottom: 20, background: message.type === "ok" ? "#dcfce7" : "#fee2e2", color: message.type === "ok" ? "#166534" : "#991b1b", fontSize: 13 }}>
          {message.text}
          <button onClick={() => setMessage(null)} style={{ float: "right", background: "none", border: "none", cursor: "pointer", color: "inherit" }}>×</button>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Exportar */}
        <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", padding: "20px 24px" }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Exportar meus dados</div>
          <p style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 14 }}>
            Baixe um arquivo JSON com todas as suas entries, sessões e submissões (art. 18, II — portabilidade).
          </p>
          <button onClick={handleExport} disabled={exporting}
            style={{ background: "var(--color-primary)", color: "#fff", border: "none", borderRadius: "var(--radius)", padding: "8px 16px", cursor: exporting ? "not-allowed" : "pointer", fontSize: 14, opacity: exporting ? 0.7 : 1 }}>
            {exporting ? "Exportando…" : "Baixar JSON"}
          </button>
        </div>

        {/* Apagar */}
        <div style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", padding: "20px 24px", border: "1px solid #fecaca" }}>
          <div style={{ fontWeight: 600, marginBottom: 6, color: "#dc2626" }}>Apagar dados de tracking</div>
          <p style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 14 }}>
            Remove permanentemente eventos, sessões e entries não aprovadas (art. 18, VI — eliminação).
            Submissões aprovadas são mantidas por obrigação legal (5 anos).
          </p>
          {!confirmDelete ? (
            <button onClick={() => setConfirmDelete(true)}
              style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: "var(--radius)", padding: "8px 16px", cursor: "pointer", fontSize: 14 }}>
              Apagar meus dados
            </button>
          ) : (
            <div>
              <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                Digite seu e-mail <strong>{auth?.user.email}</strong> para confirmar:
              </p>
              <input
                value={deleteInput} onChange={(e) => setDeleteInput(e.target.value)}
                placeholder={auth?.user.email}
                style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius)", padding: "8px 12px", fontSize: 14, width: "100%", marginBottom: 10, boxSizing: "border-box" }}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={handleDelete} disabled={deleting || deleteInput !== auth?.user.email}
                  style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: "var(--radius)", padding: "8px 16px", cursor: deleteInput !== auth?.user.email ? "not-allowed" : "pointer", fontSize: 14, opacity: deleteInput !== auth?.user.email ? 0.5 : 1 }}>
                  {deleting ? "Apagando…" : "Confirmar exclusão"}
                </button>
                <button onClick={() => { setConfirmDelete(false); setDeleteInput(""); }}
                  style={{ background: "transparent", border: "1px solid var(--color-border)", borderRadius: "var(--radius)", padding: "8px 16px", cursor: "pointer", fontSize: 14 }}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
