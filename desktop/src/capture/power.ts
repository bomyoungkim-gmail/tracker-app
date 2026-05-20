import type { PowerState } from "@tracker/shared";

export type PowerEvent = "lock-screen" | "unlock-screen" | "suspend" | "resume" | "shutdown";

export interface PowerMonitorAdapter {
  on(event: PowerEvent, handler: () => void): void;
}

let currentPowerState: PowerState = "awake";

export function getCurrentPowerState(): PowerState {
  return currentPowerState;
}

export function registerPowerEvents(monitor: PowerMonitorAdapter): void {
  monitor.on("lock-screen", () => { currentPowerState = "locked"; });
  monitor.on("unlock-screen", () => { currentPowerState = "awake"; });
  monitor.on("suspend", () => { currentPowerState = "sleep"; });
  monitor.on("resume", () => { currentPowerState = "awake"; });
}
