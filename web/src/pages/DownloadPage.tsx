export function DownloadPage() {
  const isWindows = navigator.userAgent.includes("Windows");
  const isMac = navigator.userAgent.includes("Macintosh");

  const releases = "https://github.com/placestecnologia/tracker-app/releases/latest";

  return (
    <div style={{ maxWidth: 600, margin: "0 auto", textAlign: "center", paddingTop: 40 }}>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>Instalar Lawrence Time Tracker</h1>
      <p style={{ color: "var(--color-text-secondary)", marginBottom: 40, fontSize: 15 }}>
        O agente desktop captura sua atividade em segundo plano e sincroniza automaticamente com o painel web.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 16, marginBottom: 40 }}>
        <DownloadCard
          os="Windows"
          icon="🪟"
          description="Windows 10 ou superior, 64-bit"
          filename="LawrenceTimeTracker-Setup.exe"
          recommended={isWindows}
          href={releases}
        />
        <DownloadCard
          os="macOS"
          icon="🍎"
          description="macOS 11 (Big Sur) ou superior — Intel e Apple Silicon"
          filename="LawrenceTimeTracker.dmg"
          recommended={isMac}
          href={releases}
        />
      </div>

      <p style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
        Todas as versões em{" "}
        <a href={releases} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-primary)" }}>
          GitHub Releases
        </a>
      </p>
    </div>
  );
}

function DownloadCard({ os, icon, description, filename, recommended, href }: {
  os: string; icon: string; description: string; filename: string; recommended: boolean; href: string;
}) {
  return (
    <div style={{
      background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)",
      padding: "20px 24px", border: recommended ? "2px solid var(--color-primary)" : "1px solid var(--color-border)",
      display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16,
    }}>
      <div style={{ textAlign: "left" }}>
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 2 }}>{icon} {os}</div>
        <div style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>{description}</div>
        {recommended && <div style={{ fontSize: 12, color: "var(--color-primary)", marginTop: 4, fontWeight: 600 }}>Recomendado para seu sistema</div>}
      </div>
      <a href={href} target="_blank" rel="noopener noreferrer"
        style={{ background: "var(--color-primary)", color: "#fff", textDecoration: "none", borderRadius: "var(--radius)", padding: "10px 20px", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap" }}>
        Baixar {filename.split(".").pop()?.toUpperCase()}
      </a>
    </div>
  );
}
