// Tracks whether the user produced input during the current polling window by
// sampling powerMonitor.getSystemIdleTime() every 2s. If idle time decreases
// between samples, input occurred. This is more accurate than checking idle
// at a single point in time (which can miss bursts of activity mid-window).

interface InputTracker {
  hadInputInCurrentWindow(): boolean;
  resetWindow(): void;
  stop(): void;
}

export function createInputTracker(sampleIntervalMs = 2000): InputTracker {
  let hadInputThisWindow = false;
  let lastIdleSeconds: number | null = null;

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { powerMonitor } = require("electron") as typeof import("electron");

  const timer = setInterval(() => {
    const idle = powerMonitor.getSystemIdleTime();
    if (lastIdleSeconds !== null && idle < lastIdleSeconds) {
      hadInputThisWindow = true;
    }
    lastIdleSeconds = idle;
  }, sampleIntervalMs);

  return {
    hadInputInCurrentWindow: () => hadInputThisWindow,
    resetWindow(): void {
      hadInputThisWindow = false;
    },
    stop(): void {
      clearInterval(timer);
    },
  };
}
