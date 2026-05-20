# Lawrence Time Tracker — Admin Guide

This guide is for **Firm Admins** (`FIRM_ADMIN` role): managing users, teams, clients, matters, and org-level settings.

---

## Roles

| Role | Capabilities |
|------|-------------|
| `LAWYER` | Track time, submit timesheets, view own entries |
| `MANAGER` | All LAWYER capabilities + review team submissions, view team entries/flags |
| `FIRM_ADMIN` | All MANAGER capabilities + manage users, teams, clients, matters, org settings |

Roles are assigned at registration or via the web admin panel.

---

## Org Settings

Navigate to **Configurações → Organização** (requires FIRM_ADMIN).

### Idle threshold
`idleThresholdSeconds` — how many seconds of no input before the agent considers the session idle.
- Default: `300` (5 min)
- Recommended range: `180–600`

### Input density
`inputDensityEnabled` — when enabled, events with very low keystroke/mouse density are flagged for review rather than billed automatically.

### Require input in active window
`requireInputInActiveWindow` — when enabled, time on a window is only counted if the user had keyboard/mouse input in that window (not just focus).

Changes to these settings are picked up by the desktop agent within 30 minutes (next policy sync).

---

## Managing Users

Users self-register at `https://app.lawrencetracker.com`. After registration they belong to the org of the invited email domain (or the firm chosen during onboarding).

To change a user's role, use the web admin panel: **Equipe → (usuário) → Papel**.

---

## Teams

Teams group lawyers under a manager for submission review.

**Create a team**
```
POST /teams
{ "name": "Contencioso" }
```

**Add a member**
```
POST /teams/:id/members
{ "userId": "uuid" }
```

**Remove a member**
```
DELETE /teams/:id/members/:userId
```

A user can be in multiple teams. The manager sees submissions from all users in any of their teams.

---

## Clients & Matters

### Clients
A **Client** is a company or individual that the firm provides services to. Clients group related **Matters**.

**Create client**
```
POST /clients
{ "name": "Empresa XYZ Ltda" }
```

### Matters
A **Matter** is a specific case, project, or retainer. Time entries are always attributed to a Matter (or left uncategorized).

**Create matter**
```
POST /clients/:clientId/matters
{
  "name": "Ação Trabalhista 2026",
  "matchPatterns": ["WINWORD.EXE", "acrobat*", "*pdf*"]
}
```

**matchPatterns** are glob patterns matched against the desktop process name. When a lawyer opens an application matching a pattern and has no active matter selected, the agent auto-suggests (or auto-assigns after 3 manual confirmations) this matter.

Glob rules:
- `*` matches any characters
- `?` matches a single character
- Matching is case-insensitive

**Archive a matter**
```
DELETE /matters/:id
```
Archived matters no longer appear in the matter picker. Any running session on that matter is cleared.

**Update a matter**
```
PUT /matters/:id
{ "name": "New Name", "matchPatterns": ["*.docx"] }
```

---

## Anti-Cheat Flags

The system automatically flags suspicious patterns for manager review.

| Flag | Trigger |
|------|---------|
| `LONG_SESSION_NO_IDLE` | Session longer than 6 hours with zero idle time recorded |
| `EXCESSIVE_DAILY_HOURS` | Total active hours on a calendar day exceeds 12 hours |
| `SUSPICIOUS_INPUT_PATTERN` | Input events arrive at suspiciously regular intervals (low variance) |
| `ENTRY_NO_DESCRIPTION` | Time entry was promoted to draft without a description |

Flags appear in the manager drilldown view next to the affected entry.

---

## Submission Workflow

```
DRAFT → SUBMITTED → APPROVED → EXPORTED
                 ↘ REJECTED
```

1. **Lawyer** reviews entries, adds descriptions, then submits the period.
2. **Manager** reviews in the Pending tab. Can approve or reject with comment.
3. On approval, status moves to APPROVED. Manager can then export to CSV or mark as EXPORTED for billing system sync.
4. Rejected submissions return to the lawyer for correction and re-submission.

### Batch approve
Managers can select multiple pending submissions and approve them at once via the "Aprovar selecionados" button in the Pending tab.

---

## Data Retention & LGPD

- Raw event data (keystroke density, process names, window titles) is stored for **180 days** then purged automatically.
- Window titles are stored on the server along with their SHA-256 hash. Encryption at rest (AWS KMS) is planned for a future release.
- Users can request a full data export (`GET /account/data-export`) or account deletion (`DELETE /account/data`) at any time.
- Firm Admins can see aggregated metrics but the manager drilldown blurs process names and descriptions by default — click to reveal.

---

## Desktop Agent Management

Agent instances are registered automatically on first launch. Firm Admins can view registered instances via the database (no UI yet — planned).

Agent version is reported with every event. If a lawyer's agent is outdated, the auto-updater will install the latest version on next restart.

**Release channels:**
- `stable` — production builds, recommended for all users
- `beta` — pre-release builds for testing (opt-in via `RELEASE_CHANNEL=beta` env var or electron-builder config)
