// Polls active-win every POLL_MS to get the currently focused window.
// active-win is ESM-only; dynamic import used to avoid CJS issues.

const POLL_MS = 30_000;

export interface WindowInfo {
  processName: string;
  title: string | null;
}

let _activeWin: typeof import("active-win") | null = null;

async function getActiveWin() {
  if (!_activeWin) _activeWin = await import("active-win");
  return _activeWin;
}

export async function captureActiveWindow(): Promise<WindowInfo | null> {
  try {
    const { activeWindow } = await getActiveWin();
    const result = await activeWindow();
    if (!result) return null;
    return {
      processName: result.owner.name,
      title: result.title ?? null,
    };
  } catch {
    return null;
  }
}

export function startWindowPoller(onCapture: (info: WindowInfo | null) => void): () => void {
  const id = setInterval(async () => {
    const info = await captureActiveWindow();
    onCapture(info);
  }, POLL_MS);

  return () => clearInterval(id);
}
