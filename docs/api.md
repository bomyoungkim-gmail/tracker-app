# Lawrence Time Tracker — API Reference

Base URL: `https://api.lawrencetracker.com`

All authenticated endpoints require:
```
Authorization: Bearer <accessToken>
```

---

## Authentication

### `POST /auth/register`
Register a new user account.

**Body**
```json
{ "email": "user@firm.com", "password": "...", "name": "Ana Lima", "firmName": "Lima Advogados" }
```
**Response 201**
```json
{ "accessToken": "...", "refreshToken": "..." }
```

---

### `POST /auth/login`
Authenticate and obtain tokens.

**Body**
```json
{ "email": "user@firm.com", "password": "..." }
```
**Response 200**
```json
{ "accessToken": "...", "refreshToken": "..." }
```

---

### `POST /auth/refresh`
Exchange a refresh token for new access + refresh tokens.

**Body**
```json
{ "refreshToken": "..." }
```
**Response 200**
```json
{ "accessToken": "...", "refreshToken": "..." }
```

---

### `POST /auth/logout`
Revoke the current refresh token. Requires auth.

**Response 204** — no body

---

## Entries

### `GET /entries`
List entries for the authenticated user within a time range.

**Query params**
| Param | Type | Description |
|-------|------|-------------|
| `from` | ISO 8601 | Start datetime (inclusive) |
| `to`   | ISO 8601 | End datetime (inclusive) |

**Response 200** — array of `Entry`

---

### `GET /entries/uncategorized`
List entries that have no matter assigned. Used by the desktop agent's inbox.

**Response 200** — array of `Entry`

---

### `PUT /entries/:id`
Update an entry's matter, description, or billability.

**Body** (all fields optional)
```json
{
  "matterId": "uuid | null",
  "description": "string | null",
  "isBillable": true
}
```
**Response 200** — updated `Entry`

---

### `PATCH /entries/bulk-billable`
Set all DRAFT entries on a given calendar day to billable or non-billable.

**Body**
```json
{ "date": "2026-05-20", "isBillable": true }
```
**Response 200**
```json
{ "updated": 12 }
```

---

### `POST /entries/merge`
Merge two or more consecutive entries into a single entry.

**Body**
```json
{ "entryIds": ["uuid1", "uuid2"] }
```
**Response 200** — merged `Entry`

---

### `POST /entries/:id/split`
Split an entry at a given offset in seconds.

**Body**
```json
{ "splitAtSeconds": 1800 }
```
**Response 200** — `{ "a": Entry, "b": Entry }`

---

## Submissions

### `POST /submissions`
Submit a time period for manager review.

**Body**
```json
{ "periodStart": "2026-05-01", "periodEnd": "2026-05-31" }
```
**Response 201** — `Submission`

---

### `GET /submissions`
List the authenticated user's submissions.

**Response 200** — array of `Submission`

---

### `DELETE /submissions/:id`
Retract a PENDING submission (soft delete).

**Response 204** — no body

---

### `GET /submissions/:id/export/csv`
Download a CSV of all entries in the submission.

**Response 200** — `text/csv`

---

## Manager

> All `/manager/*` routes require role `MANAGER` or `FIRM_ADMIN`.

### `GET /manager/team`
List team members with their billable hours summary for the current month.

**Response 200** — array of `TeamMember`

---

### `GET /manager/team/:userId/flags`
Return inconsistency flags for a team member (e.g. `idle_gap`, `no_description`).

**Response 200**
```json
{ "flags": [{ "date": "2026-05-10", "type": "idle_gap", "details": "..." }] }
```

---

### `GET /manager/team/:userId/entries`
List entries for a specific team member within a time range.

**Query params**: `from`, `to` (ISO 8601)

**Response 200** — array of `Entry`

---

### `GET /manager/team/submissions`
List all pending submissions from team members.

**Response 200** — array of `Submission`

---

### `GET /manager/team/submissions/:userId`
List submissions for a specific team member.

**Response 200** — array of `Submission`

---

### `POST /manager/submissions/batch-approve`
Approve multiple pending submissions at once.

**Body**
```json
{ "submissionIds": ["uuid1", "uuid2"] }
```
**Response 200** — array of approved `Submission`

---

### `POST /manager/submissions/:id/export`
Mark a submission as EXPORTED (after billing system sync).

**Response 200** — updated `Submission`

---

### `GET /manager/matters`
List all matters for the firm, with billable hours summary.

**Response 200** — array of `MatterSummary`

---

## Clients & Matters

### `POST /clients`
Create a new client. Requires `FIRM_ADMIN`.

**Body**
```json
{ "name": "Empresa ABC Ltda" }
```
**Response 201** — `Client`

---

### `GET /clients`
List all active clients for the org.

**Response 200** — array of `Client`

---

### `POST /clients/:id/matters`
Create a matter under a client.

**Body**
```json
{
  "name": "Contrato Fornecimento 2026",
  "matchPatterns": ["WINWORD.EXE", "acrobat*"]
}
```
**Response 201** — `Matter`

---

### `GET /clients/:id/matters`
List active matters for a client.

**Response 200** — array of `Matter`

---

### `GET /matters/recently-archived`
List matters archived in the last 30 days.

**Response 200** — array of `Matter`

---

### `DELETE /matters/:id`
Archive a matter (soft delete). Requires `FIRM_ADMIN`.

**Response 204** — no body

---

### `PUT /matters/:id`
Update matter name or matchPatterns.

**Body** (all optional)
```json
{ "name": "New Name", "matchPatterns": ["excel*"] }
```
**Response 200** — updated `Matter`

---

## Org / Settings

### `GET /org/activity-policy`
Fetch the org's activity capture policy (idle threshold, input density settings).

**Response 200**
```json
{
  "idleThresholdSeconds": 300,
  "requireInputInActiveWindow": false,
  "inputDensityEnabled": false,
  "activityPolicyVersion": "v2"
}
```

---

### `GET /org/matter-match`
Auto-match a process/window title to a matter via glob patterns.

**Query params**
| Param | Type | Description |
|-------|------|-------------|
| `process` | string | Process name (e.g. `WINWORD.EXE`) |
| `title`   | string | Window title (optional) |

**Response 200**
```json
{ "matterId": "uuid | null" }
```

---

### `GET /org/settings`
Fetch firm-level settings. Requires `FIRM_ADMIN`.

**Response 200** — `OrgSettings`

---

### `PUT /org/settings`
Update firm-level settings. Requires `FIRM_ADMIN`.

**Body** (all optional)
```json
{
  "idleThresholdSeconds": 300,
  "requireInputInActiveWindow": false,
  "inputDensityEnabled": true
}
```
**Response 200** — updated `OrgSettings`

---

## Teams

### `GET /teams`
List teams in the org.

**Response 200** — array of `Team`

---

### `POST /teams`
Create a team. Requires `FIRM_ADMIN`.

**Body**
```json
{ "name": "Trabalhista" }
```
**Response 201** — `Team`

---

### `POST /teams/:id/members`
Add a user to a team. Requires `FIRM_ADMIN`.

**Body**
```json
{ "userId": "uuid" }
```
**Response 200** — updated `Team`

---

### `DELETE /teams/:id/members/:userId`
Remove a user from a team. Requires `FIRM_ADMIN`.

**Response 204** — no body

---

### `GET /teams/users`
List all users in the org (for team assignment UI).

**Response 200** — array of `{ id, name, email, role }`

---

## Agent

### `POST /agent/instances`
Register a desktop agent instance. Called automatically on first launch.

**Body**
```json
{
  "platform": "win32",
  "osVersion": "Windows 11",
  "agentVersion": "1.2.0",
  "hostname": "LAPTOP-XYZ"
}
```
**Response 201** — `AgentInstance`

---

## Account (LGPD)

### `GET /account/data-export`
Export all personal data as JSON (LGPD Art. 18).

**Response 200** — JSON blob of user data

---

### `DELETE /account/data`
Request account deletion (anonymises personal data).

**Response 204** — no body

---

## Common Types

### `Entry`
```ts
{
  id: string;
  matterId: string | null;
  primaryProcess: string;
  startedAt: string; // ISO 8601
  endedAt: string;
  billableSeconds: number;
  isBillable: boolean;
  description: string | null;
  status: "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED" | "EXPORTED";
}
```

### `Submission`
```ts
{
  id: string;
  userId: string;
  periodStart: string;
  periodEnd: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPORTED";
  createdAt: string;
  reviewedAt: string | null;
  reviewComment: string | null;
}
```

### `Matter`
```ts
{
  id: string;
  name: string;
  clientId: string;
  archived: boolean;
  matchPatterns: string[];
}
```

---

## Error format

All errors return:
```json
{ "error": "Human-readable message or Zod flatten object" }
```

HTTP status codes: `400` validation, `401` unauthenticated, `403` forbidden, `404` not found, `409` conflict, `500` internal.
