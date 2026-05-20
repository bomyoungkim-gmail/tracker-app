# Lawrence Time Tracker — Desktop Agent FAQ

---

## Installation

### Where do I download the agent?
Download the latest installer from the GitHub Releases page of this repository (or from the link provided by your firm admin).

- **Windows**: `Lawrence-Time-Tracker-Setup-x.y.z.exe`
- **macOS**: `Lawrence-Time-Tracker-x.y.z.dmg`

### Does it start automatically?
Yes. On first launch the agent enables "start at login" automatically. You can disable this in **Configurações → Conta → Iniciar com o sistema**.

### Where is the data stored locally?
The SQLite database is stored at:
- **Windows**: `%APPDATA%\lawrence-time-tracker\tracker.db`
- **macOS**: `~/Library/Application Support/lawrence-time-tracker/tracker.db`

---

## Permissions

### macOS: "Screen recording permission required"
The agent needs Screen Recording permission to read the active window title. Go to:
**System Preferences → Privacy & Security → Screen Recording → enable Lawrence Time Tracker**

The agent will show a banner in the main window if this permission is missing. Time is still tracked (process name + duration), but window titles will be blank.

### Windows: Do I need to run as administrator?
No. The agent runs as the current user. No elevated permissions are required.

---

## Tracking Behaviour

### What does the agent record?
Each 30-second window: active application process name, active window title, a SHA-256 hash of that title (used by the server for aggregation), whether the user had keyboard/mouse input, and the active matter.

### What is NOT recorded?
- Screenshots
- Keystrokes or clipboard contents
- Any data outside the focused application

### How does idle detection work?
If the system has no keyboard/mouse input for **5 minutes** (configurable by firm admin), the session is marked idle and the agent auto-pauses. When input resumes, the agent auto-resumes and asks what to do with the idle gap.

### What is Incognito mode?
Toggle the 🕵️ button in the main window or tray. While active:
- Process name and window title are replaced with blanks
- Events are still recorded (duration counts) but attributed to no specific app
- The tray icon turns purple

Use this when working on personal matters or anything you don't want associated with a client.

### What are "after hours" settings?
In **Configurações → Privacidade → Capturar fora do horário comercial**: when disabled, the agent skips recording events outside 08:00–20:00 local time. This prevents accidental after-hours billing.

---

## Matters & Auto-Assignment

### How does matter auto-suggestion work?
If your firm has configured `matchPatterns` on a matter (e.g. `WINWORD.EXE` → *Contrato XYZ*), the agent will suggest that matter via a blue banner when it detects the matching process. You can accept or dismiss.

### What is matter learning?
After you manually assign a matter to a specific app 3 times, the agent remembers the association and auto-assigns it for you going forward (without the suggestion banner). This is stored locally on your machine.

### Can I clear a learned association?
Not yet via the UI. You can delete the `matter_confirmations` table entries in the local SQLite database to reset.

---

## Sync & Connectivity

### What happens when I'm offline?
Events are stored locally in SQLite. The agent retries sync every 5 minutes. Up to 5 retry attempts are made per batch; after that, events are skipped.

### How often does the agent sync?
- Events: every 5 minutes, or immediately when the local buffer reaches 200 unsent events
- Matters list: every 30 minutes
- Activity policy (idle threshold, etc.): every 30 minutes

### How do I know the agent is working?
The system tray icon shows the current state:
- ▶ Normal — recording
- ⏸ Paused — manually paused or idle
- 🕵️ Incognito — incognito mode active
- ✗ Offline — not authenticated

Click the tray icon to open the main window and see recent activity.

---

## Updates

### How do updates work?
The agent checks for updates automatically on startup (and periodically). When a new version is available, it downloads in the background and installs on next restart.

### What are beta updates?
Beta builds (`-beta.x` tags) are released to the `beta` channel before stable. To opt into beta updates, contact your firm admin.

---

## Troubleshooting

### The agent shows "Carregando..." and never loads
1. Check internet connectivity — the agent tries to fetch today's entries from the server on open.
2. Log out and log back in: tray → **Sair** → reopen and log in again.
3. If the issue persists, check the logs at `%APPDATA%\lawrence-time-tracker\logs\` (Windows) or `~/Library/Logs/lawrence-time-tracker/` (macOS).

### The agent keeps flickering / reloading
This is usually caused by the event-recorded IPC message triggering a React re-render loop. Make sure you are on agent version ≥ 1.1.0. If upgrading doesn't help, report the issue with your agent version and OS.

### Time entries are missing from the web app
1. Check the agent is running (tray icon visible)
2. Open the main window — if it shows "Não autenticado", log in again
3. Trigger a manual sync: close and reopen the main window (this re-fires the uploader)
4. Entries may take up to 5 minutes to appear in the web app

### macOS: agent doesn't appear in tray after startup
On macOS Sonoma and later, login items may be hidden by default. Check **System Settings → General → Login Items** and ensure Lawrence Time Tracker is listed and enabled.

---

## Privacy & Security

### Does the server ever see my window titles?
Yes. Window titles are stored on the server and used for session aggregation. A SHA-256 hash of each title is also stored so the aggregation job can group sessions without decrypting stored data. Encryption of window titles at rest (AWS KMS) is planned for a future release.

### Can my manager see what I'm working on?
Managers see:
- Which application (process name) was active
- Entry descriptions (that you write)
- Duration and billable status

Managers do **not** see window title plaintext. The drilldown view blurs process names and descriptions by default; managers must click to reveal them.

### How do I request my data or delete my account?
In the web app: **Configurações → Conta → Exportar dados** or **Excluir conta**. This fulfils LGPD Art. 18 rights.
