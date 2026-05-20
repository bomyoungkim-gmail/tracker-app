import { contextBridge, ipcRenderer } from "electron";
import type { LocalMatter } from "../storage/db.js";

export interface DesktopEntry {
  id: string;
  matterId: string | null;
  primaryProcess: string;
  startedAt: string;
  endedAt: string;
  billableSeconds: number;
  isBillable: boolean;
  description: string | null;
  status: "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";
}

contextBridge.exposeInMainWorld("tracker", {
  getMatters: (): Promise<LocalMatter[]> => ipcRenderer.invoke("get-matters"),
  setMatter: (id: string | null): Promise<void> => ipcRenderer.invoke("set-matter", id),
  storeTokens: (accessToken: string, refreshToken: string): Promise<void> =>
    ipcRenderer.invoke("store-tokens", accessToken, refreshToken),
  logout: (): Promise<void> => ipcRenderer.invoke("logout"),
  quit: (): Promise<void> => ipcRenderer.invoke("quit"),
  getTodayEntries: (): Promise<DesktopEntry[]> => ipcRenderer.invoke("get-today-entries"),
  getUncategorizedEntries: (): Promise<DesktopEntry[]> => ipcRenderer.invoke("get-uncategorized-entries"),
  updateEntry: (id: string, data: Partial<{ matterId: string | null; description: string; isBillable: boolean }>): Promise<DesktopEntry> =>
    ipcRenderer.invoke("update-entry", id, data),
  onEventRecorded: (cb: (data: { matterId: string | null; isIdle: boolean }) => void) => {
    ipcRenderer.on("event-recorded", (_ev, data) => cb(data));
  },
  onOpenMatterPicker: (cb: () => void) => {
    ipcRenderer.on("open-matter-picker", () => cb());
  },
  onIdleReturn: (cb: (data: { idleSeconds: number }) => void) => {
    ipcRenderer.on("idle-return", (_ev, data) => cb(data));
  },
  onMatterArchived: (cb: (matterId: string) => void) => {
    ipcRenderer.on("matter-archived", (_ev, id) => cb(id));
  },
  openWebPanel: (): Promise<void> => ipcRenderer.invoke("open-web-panel"),
  dismissContinuousAlert: (): Promise<void> => ipcRenderer.invoke("dismiss-continuous-alert"),
  onAutoPaused: (cb: () => void) => {
    ipcRenderer.on("auto-paused", () => cb());
  },
  onContinuousAlert: (cb: () => void) => {
    ipcRenderer.on("continuous-alert", () => cb());
  },
  onMacosPermissionRequired: (cb: (permission: string) => void) => {
    ipcRenderer.on("macos-permission-required", (_ev, permission) => cb(permission));
  },
  onMatterSuggestion: (cb: (data: { matterId: string; matterName: string; clientName: string }) => void) => {
    ipcRenderer.on("matter-suggestion", (_ev, data) => cb(data));
  },
  toggleIncognito: (): Promise<boolean> => ipcRenderer.invoke("toggle-incognito"),
  getIncognito: (): Promise<boolean> => ipcRenderer.invoke("get-incognito"),
  setCaptureAfterHours: (value: boolean): Promise<void> => ipcRenderer.invoke("set-capture-after-hours", value),
});
