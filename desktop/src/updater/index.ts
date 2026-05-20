import { autoUpdater } from "electron-updater";
import { dialog, BrowserWindow } from "electron";

export function setupAutoUpdater(getMainWindow: () => BrowserWindow | null): void {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", (info) => {
    const win = getMainWindow();
    const opts = {
      type: "info" as const,
      title: "Atualização disponível",
      message: `Lawrence Time Tracker v${info.version} está disponível.`,
      detail: "A atualização será baixada em segundo plano.",
      buttons: ["Baixar agora", "Depois"],
      defaultId: 0,
    };
    (win ? dialog.showMessageBox(win, opts) : dialog.showMessageBox(opts)).then(({ response }) => {
      if (response === 0) autoUpdater.downloadUpdate();
    });
  });

  autoUpdater.on("update-downloaded", (info) => {
    const win = getMainWindow();
    const opts = {
      type: "info" as const,
      title: "Pronto para instalar",
      message: `Lawrence Time Tracker v${info.version} foi baixado.`,
      detail: "O aplicativo será reiniciado para instalar a atualização.",
      buttons: ["Reiniciar agora", "Depois"],
      defaultId: 0,
    };
    (win ? dialog.showMessageBox(win, opts) : dialog.showMessageBox(opts)).then(({ response }) => {
      if (response === 0) autoUpdater.quitAndInstall();
    });
  });

  autoUpdater.on("error", (err) => {
    console.error("[updater] error:", err.message);
  });

  // Check for updates 10s after startup, then every 4h
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
    setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 4 * 60 * 60 * 1000);
  }, 10_000);
}
