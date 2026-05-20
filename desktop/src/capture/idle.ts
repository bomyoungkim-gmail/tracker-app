// Wraps Electron's powerMonitor.getSystemIdleTime().
// Separated into its own module so the main process can inject it
// and tests can mock it without loading Electron.

export interface IdleDetector {
  getIdleSeconds(): number;
}

// Production implementation — requires Electron main process context.
export function createElectronIdleDetector(): IdleDetector {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { powerMonitor } = require("electron") as typeof import("electron");
  return {
    getIdleSeconds: () => powerMonitor.getSystemIdleTime(),
  };
}
