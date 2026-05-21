// eslint-disable-next-line @typescript-eslint/no-require-imports
const Sentry = (() => { try { return require("@sentry/electron/main"); } catch { return null; } })();
import { app, BrowserWindow, globalShortcut, ipcMain, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDb } from "../storage/db.js";
import { createUploader } from "../sync/uploader.js";
import { syncMatters } from "../sync/matters-sync.js";
import { syncActivityPolicy } from "../sync/policy-sync.js";
import { startWindowPoller } from "../capture/window.js";
import { createElectronIdleDetector } from "../capture/idle.js";
import { registerPowerEvents, getCurrentPowerState } from "../capture/power.js";
import { buildEvent } from "../capture/event-builder.js";
import { createInputTracker } from "../capture/input.js";
import { setupTray, refreshTrayMenu } from "./tray.js";
import {
  getStoredToken,
  getValidToken,
  storeTokens,
  clearTokens,
  getStoredAgentInstanceId,
} from "./auth-store.js";
import { setupAutoUpdater } from "../updater/index.js";

if (process.env["SENTRY_DSN"] && Sentry) {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
  Sentry.init({ dsn: process.env["SENTRY_DSN"] });
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const API_BASE = process.env["TRACKER_API_BASE"] ?? "https://api.lawrencetracker.com";
const UPLOAD_INTERVAL_MS = 5 * 60 * 1000;
const MATTERS_SYNC_INTERVAL_MS = 30 * 60 * 1000;
const IDLE_THRESHOLD_DEFAULT = 300; // seconds

let currentMatterId: string | null = null;
let isPausedByUser = false;
let isIncognito = false;
let captureAfterHours = true;
let lastSuggestedMatterId: string | null = null;

function globMatchLocal(pattern: string, text: string): boolean {
  const re = new RegExp("^" + pattern.toLowerCase().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
  return re.test(text.toLowerCase());
}

function findMatchingMatter(matters: import("../storage/db.js").LocalMatter[], processName: string): import("../storage/db.js").LocalMatter | null {
  for (const m of matters) {
    for (const pat of m.matchPatterns) {
      if (globMatchLocal(pat, processName)) return m;
    }
  }
  return null;
}
let autoPaused = false;
let isCurrentlyIdle = false;
let mainWindow: BrowserWindow | null = null;

// 4h continuous work tracking
let continuousActiveStart: number | null = null;
let continuousAlertFired = false;

app.whenReady().then(async () => {
  // Enable autostart on first run
  if (!app.getLoginItemSettings().openAtLogin) {
    app.setLoginItemSettings({ openAtLogin: true });
  }

  const AGENT_VERSION = app.getVersion();
  const db = createDb(path.join(app.getPath("userData"), "tracker.db"));
  const idleDetector = createElectronIdleDetector();

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { powerMonitor } = require("electron") as typeof import("electron");
  registerPowerEvents(powerMonitor);

  const getToken = (): Promise<string | null> => getValidToken(API_BASE).catch(() => null);

  // ─── IPC handlers ────────────────────────────────────────────────────────

  ipcMain.handle("get-matters", () => db.getActiveMatters());
  let lastWindowProcessName: string | null = null;

  ipcMain.handle("set-matter", (_ev, id: string | null) => {
    currentMatterId = id;
    if (id && lastWindowProcessName) {
      db.recordMatterConfirmation(lastWindowProcessName, id);
    }
  });

  ipcMain.handle("get-today-entries", async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const token = await getToken();
    if (!token) return db.getCachedEntriesForDay(todayStr);
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const to = new Date(); to.setHours(23, 59, 59, 999);
    try {
      const res = await fetch(`${API_BASE}/entries?from=${from.toISOString()}&to=${to.toISOString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return db.getCachedEntriesForDay(todayStr);
      const entries = await res.json() as import("../storage/db.js").CachedEntry[];
      const tx = db.raw.transaction(() => { for (const e of entries) db.upsertCachedEntry(e); });
      tx();
      return entries;
    } catch { return db.getCachedEntriesForDay(todayStr); }
  });

  ipcMain.handle("get-uncategorized-entries", async () => {
    const token = await getToken();
    if (!token) return [];
    try {
      const res = await fetch(`${API_BASE}/entries/uncategorized`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.ok ? res.json() : [];
    } catch { return []; }
  });

  ipcMain.handle("update-entry", async (_ev, id: string, data: Record<string, unknown>) => {
    const token = await getToken();
    if (!token) throw new Error("Not authenticated");
    const res = await fetch(`${API_BASE}/entries/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(`update-entry failed: ${res.status}`);
    return res.json();
  });

  ipcMain.handle("quit", () => app.quit());

  ipcMain.handle("open-web-panel", () => {
    const webUrl = process.env["TRACKER_WEB_URL"] ?? "https://app.lawrencetracker.com";
    shell.openExternal(webUrl);
  });

  ipcMain.handle("set-capture-after-hours", (_ev, value: boolean) => {
    captureAfterHours = value;
  });

  ipcMain.handle("toggle-incognito", () => {
    isIncognito = !isIncognito;
    refreshTrayMenu(trayDeps);
    return isIncognito;
  });

  ipcMain.handle("get-incognito", () => isIncognito);

  ipcMain.handle("dismiss-continuous-alert", () => {
    continuousActiveStart = Date.now(); // reset 4h clock after dismiss
    continuousAlertFired = false;
  });

  ipcMain.handle("store-tokens", async (_ev, accessToken: string, refreshToken: string) => {
    await storeTokens(accessToken, refreshToken);
    bootstrapCapture().catch(console.error);
  });

  ipcMain.handle("logout", async () => {
    // Call backend to invalidate refresh tokens
    const token = await getToken();
    if (token) {
      fetch(`${API_BASE}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    await clearTokens();
    currentMatterId = null;
    isPausedByUser = false;
    refreshTrayMenu(trayDeps);
  });

  // ─── Tray ────────────────────────────────────────────────────────────────

  const trayDeps = {
    getCurrentMatter: () => db.getActiveMatters().find((m) => m.id === currentMatterId) ?? null,
    getActiveMatters: () => db.getActiveMatters(),
    setMatter: (id: string | null) => { currentMatterId = id; refreshTrayMenu(trayDeps); },
    setPaused: (paused: boolean) => {
      isPausedByUser = paused;
      refreshTrayMenu(trayDeps);
    },
    getIsIdle: () => isCurrentlyIdle,
    getIsPaused: () => isPausedByUser,
    openMain: () => createMainWindow(),
    quit: () => app.quit(),
  };

  setupTray(trayDeps);

  // macOS permissions check (graceful degradation)
  if (process.platform === "darwin") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { systemPreferences } = require("electron") as typeof import("electron");
    const screenStatus = systemPreferences.getMediaAccessStatus("screen");
    if (screenStatus !== "granted") {
      setTimeout(() => {
        mainWindow?.webContents.send("macos-permission-required", "screen");
      }, 3000);
    }
  }

  // ─── Global shortcut ─────────────────────────────────────────────────────

  globalShortcut.register("CommandOrControl+Shift+T", () => {
    createMainWindow();
    mainWindow?.webContents.send("open-matter-picker");
  });

  // ─── Capture bootstrap ───────────────────────────────────────────────────

  let stopCapture: (() => void) | null = null;

  async function bootstrapCapture() {
    stopCapture?.();
    stopCapture = null;

    const agentInstanceId = await getStoredAgentInstanceId(API_BASE, () => getStoredToken());
    const inputTracker = createInputTracker();

    const uploader = createUploader({
      db,
      apiBase: API_BASE,
      getToken,
      agentInstanceId,
      agentVersion: AGENT_VERSION,
      batchSize: 200,
      maxAttempts: 5,
      fetch: globalThis.fetch,
    });

    const stopPoller = startWindowPoller((windowInfo) => {
      if (!windowInfo) return;
      lastWindowProcessName = windowInfo.processName;
      const idleSeconds = idleDetector.getIdleSeconds();
      const policy = db.raw
        .prepare("SELECT idleThresholdSeconds, activityPolicyVersion FROM agent_policy LIMIT 1")
        .get() as { idleThresholdSeconds: number; activityPolicyVersion: string } | undefined;

      const threshold = policy?.idleThresholdSeconds ?? IDLE_THRESHOLD_DEFAULT;
      const wasIdle = isCurrentlyIdle;
      isCurrentlyIdle = idleSeconds >= threshold;

      // Auto-pause after 10 min idle
      if (idleSeconds >= 600 && !isPausedByUser) {
        isPausedByUser = true;
        autoPaused = true;
        refreshTrayMenu(trayDeps);
        mainWindow?.webContents.send("auto-paused");
      }

      // Detect transition: idle → active → notify renderer
      if (wasIdle && !isCurrentlyIdle && idleSeconds > 30) {
        // Auto-resume if auto-paused
        if (autoPaused) {
          isPausedByUser = false;
          autoPaused = false;
          refreshTrayMenu(trayDeps);
        }
        mainWindow?.webContents.send("idle-return", { idleSeconds });
      }

      // 4h continuous active work alert
      if (!isCurrentlyIdle && !isPausedByUser) {
        if (!continuousActiveStart) continuousActiveStart = Date.now();
        if (!continuousAlertFired && Date.now() - continuousActiveStart >= 4 * 60 * 60 * 1000) {
          continuousAlertFired = true;
          mainWindow?.webContents.send("continuous-alert");
        }
      } else {
        continuousActiveStart = null;
        continuousAlertFired = false;
      }

      // Skip capture outside business hours if user opted out
      if (!captureAfterHours) {
        const h = new Date().getHours();
        if (h < 8 || h >= 20) return;
      }

      // Auto-suggest/assign matter when none selected
      if (!currentMatterId) {
        // 1. learned via past confirmations (only if matter is still active)
        const learnedId = db.getLearnedMatter(windowInfo.processName);
        const activeMatters = db.getActiveMatters();
        if (learnedId && activeMatters.some((m) => m.id === learnedId)) {
          currentMatterId = learnedId;
          lastSuggestedMatterId = null;
        } else {
          // 2. glob matchPatterns
          const matched = findMatchingMatter(db.getActiveMatters(), windowInfo.processName);
          if (matched && matched.id !== lastSuggestedMatterId) {
            lastSuggestedMatterId = matched.id;
            mainWindow?.webContents.send("matter-suggestion", { matterId: matched.id, matterName: matched.name, clientName: matched.clientName });
          }
        }
      } else {
        lastSuggestedMatterId = null;
      }

      const effectiveProcessName = isIncognito ? "" : windowInfo.processName;
      const effectiveWindowTitle = isIncognito ? null : windowInfo.title;

      const event = buildEvent({
        agentInstanceId,
        matterId: currentMatterId,
        processName: effectiveProcessName,
        windowTitle: effectiveWindowTitle,
        hadInput: inputTracker.hadInputInCurrentWindow(),
        hadInputInActiveWindow: inputTracker.hadInputInCurrentWindow(),
        idleSeconds,
        isPausedByUser: isPausedByUser || isIncognito,
        powerState: getCurrentPowerState(),
        agentVersion: AGENT_VERSION,
        activityPolicyVersion: policy?.activityPolicyVersion ?? "default",
        idleThresholdSeconds: threshold,
      });

      db.insertEvent({
        ...event,
        windowTitle: effectiveWindowTitle,
        windowTitleHash: isIncognito ? null : event.windowTitleHash,
        hadInputInActiveWindow: event.hadInputInActiveWindow ?? false,
        activityPolicyVersion: event.activityPolicyVersion ?? "default",
      });

      inputTracker.resetWindow();

      mainWindow?.webContents.send("event-recorded", {
        matterId: currentMatterId,
        isIdle: isCurrentlyIdle,
      });

      // Update tray state on idle change
      if (wasIdle !== isCurrentlyIdle) refreshTrayMenu(trayDeps);

      // Immediate upload when buffer reaches threshold
      if (db.countUnsyncedEvents() >= 200) {
        uploader.upload().catch(console.error);
      }
    });

    const uploadInterval = setInterval(() => uploader.upload(), UPLOAD_INTERVAL_MS);
    uploader.upload();

    const doPolicySync = () =>
      syncActivityPolicy({ db, apiBase: API_BASE, getToken, fetch: globalThis.fetch });
    const policySyncInterval = setInterval(doPolicySync, MATTERS_SYNC_INTERVAL_MS);
    doPolicySync();

    const doMattersSync = () =>
      syncMatters({
        db, apiBase: API_BASE, getToken, fetch: globalThis.fetch,
        onMatterArchived: (id) => {
          if (currentMatterId === id) {
            currentMatterId = null;
            refreshTrayMenu(trayDeps);
          }
          mainWindow?.webContents.send("matter-archived", id);
        },
      });
    const mattersSyncInterval = setInterval(doMattersSync, MATTERS_SYNC_INTERVAL_MS);
    doMattersSync();

    stopCapture = () => {
      stopPoller();
      clearInterval(uploadInterval);
      clearInterval(policySyncInterval);
      clearInterval(mattersSyncInterval);
    };
  }

  // Purge local SQLite data older than 30 days on startup
  db.purgeOldEvents(30);
  db.purgeOldCachedEntries(30);

  bootstrapCapture().catch(() => {
    console.log("[tracker] Not authenticated — waiting for login.");
  });

  if (app.isPackaged) {
    setupAutoUpdater(() => mainWindow);
  }

  createMainWindow();
});

function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    return;
  }
  mainWindow = new BrowserWindow({
    width: 900,
    height: 650,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env["NODE_ENV"] === "development") {
    mainWindow.loadURL(process.env["TRACKER_WEB_URL"] ?? "http://localhost:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "../../renderer/index.html"));
  }

  mainWindow.on("closed", () => { mainWindow = null; });
}

app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => { /* keep running in tray */ });
