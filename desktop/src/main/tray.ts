import { Tray, Menu, nativeImage } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LocalMatter } from "../storage/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface TrayDeps {
  getCurrentMatter: () => LocalMatter | null;
  getActiveMatters: () => LocalMatter[];
  setMatter: (id: string | null) => void;
  setPaused: (paused: boolean) => void;
  getIsIdle: () => boolean;
  getIsPaused: () => boolean;
  openMain: () => void;
  quit: () => void;
}

let tray: Tray | null = null;

function stateIcon(): string {
  // Prefer named icon files; fall back to generic
  const __assets = path.join(__dirname, "../../assets");
  return path.join(__assets, "tray-icon.png");
}

function stateLabel(deps: TrayDeps): string {
  if (deps.getIsPaused()) return "⚫ Pausado";
  if (deps.getIsIdle()) return "🟡 Ocioso";
  return "🟢 Ativo";
}

export function setupTray(deps: TrayDeps): void {
  const iconPath = stateIcon();
  tray = new Tray(nativeImage.createFromPath(iconPath));
  tray.setToolTip("Lawrence Time Tracker");
  tray.on("click", () => deps.openMain());
  refreshTrayMenu(deps);
}

export function refreshTrayMenu(deps: TrayDeps): void {
  if (!tray) return;
  const matter = deps.getCurrentMatter();
  const matters = deps.getActiveMatters();
  const isPaused = deps.getIsPaused();

  tray.setToolTip(`Lawrence Time Tracker — ${stateLabel(deps)}`);

  const matterItems = matters.map((m) => ({
    label: m.name,
    type: "radio" as const,
    checked: matter?.id === m.id,
    click: () => { deps.setMatter(m.id); },
  }));

  const contextMenu = Menu.buildFromTemplate([
    { label: stateLabel(deps), enabled: false },
    { label: matter ? matter.name : "Sem matter", enabled: false },
    { type: "separator" },
    {
      label: isPaused ? "Retomar captura" : "Pausar 15min",
      click: () => {
        if (isPaused) {
          deps.setPaused(false);
        } else {
          deps.setPaused(true);
          setTimeout(() => { deps.setPaused(false); }, 15 * 60 * 1000);
        }
      },
    },
    { type: "separator" },
    {
      label: "Trocar matter",
      submenu: [
        { label: "Sem matter", type: "radio" as const, checked: !matter, click: () => deps.setMatter(null) },
        ...matterItems,
      ],
    },
    { label: "Abrir painel", click: () => deps.openMain() },
    { type: "separator" },
    { label: "Sair", click: () => deps.quit() },
  ]);

  tray.setContextMenu(contextMenu);
}
