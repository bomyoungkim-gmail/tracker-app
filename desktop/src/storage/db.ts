import Database from "better-sqlite3";

export interface LocalEvent {
  idempotencyKey: string;
  occurredAt: Date;
  matterId: string | null;
  agentInstanceId: string;
  durationSeconds: number;
  processName: string;
  windowTitle: string | null;
  windowTitleHash: string | null;
  hadInput: boolean;
  hadInputInActiveWindow: boolean;
  isIdle: boolean;
  isPausedByUser: boolean;
  powerState: string;
  agentVersion: string;
  activityPolicyVersion: string;
}

export interface LocalEventRow extends Omit<LocalEvent, "occurredAt" | "hadInput" | "hadInputInActiveWindow" | "isIdle" | "isPausedByUser"> {
  occurredAt: string;
  hadInput: number;
  hadInputInActiveWindow: number;
  isIdle: number;
  isPausedByUser: number;
  synced: number;
  attempts: number;
}

export interface LocalMatter {
  id: string;
  name: string;
  clientId: string;
  clientName: string;
  archived: boolean;
  matchPatterns: string[];
}

export interface CachedEntry {
  id: string;
  matterId: string | null;
  primaryProcess: string;
  startedAt: string;
  endedAt: string;
  billableSeconds: number;
  isBillable: boolean;
  description: string | null;
  status: string;
}

export interface LocalDb {
  raw: Database.Database;
  insertEvent(event: LocalEvent): void;
  getUnsyncedEvents(limit: number): LocalEventRow[];
  countUnsyncedEvents(): number;
  markSynced(idempotencyKeys: string[]): void;
  incrementAttempts(idempotencyKeys: string[]): void;
  purgeOldEvents(retentionDays: number): void;
  upsertMatter(matter: LocalMatter): void;
  getActiveMatters(): LocalMatter[];
  markMatterArchived(id: string): void;
  upsertCachedEntry(entry: CachedEntry): void;
  getCachedEntriesForDay(date: string): CachedEntry[];
  purgeOldCachedEntries(retentionDays: number): void;
  recordMatterConfirmation(processName: string, matterId: string): void;
  getLearnedMatter(processName: string): string | null;
  close(): void;
}

export function createDb(path: string): LocalDb {
  const raw = new Database(path);
  raw.pragma("journal_mode = WAL");

  raw.exec(`
    CREATE TABLE IF NOT EXISTS events (
      idempotencyKey TEXT PRIMARY KEY,
      occurredAt TEXT NOT NULL,
      matterId TEXT,
      agentInstanceId TEXT NOT NULL,
      durationSeconds INTEGER NOT NULL,
      processName TEXT NOT NULL,
      windowTitle TEXT,
      windowTitleHash TEXT,
      hadInput INTEGER NOT NULL,
      hadInputInActiveWindow INTEGER NOT NULL,
      isIdle INTEGER NOT NULL,
      isPausedByUser INTEGER NOT NULL,
      powerState TEXT NOT NULL,
      agentVersion TEXT NOT NULL,
      activityPolicyVersion TEXT NOT NULL DEFAULT 'default',
      synced INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS matters_cache (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      clientId TEXT NOT NULL,
      clientName TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      matchPatterns TEXT NOT NULL DEFAULT '[]',
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS agent_policy (
      id INTEGER PRIMARY KEY DEFAULT 1,
      idleThresholdSeconds INTEGER NOT NULL DEFAULT 300,
      requireInputInActiveWindow INTEGER NOT NULL DEFAULT 0,
      inputDensityEnabled INTEGER NOT NULL DEFAULT 0,
      activityPolicyVersion TEXT NOT NULL DEFAULT 'default'
    );

    INSERT OR IGNORE INTO agent_policy (id) VALUES (1);

    CREATE TABLE IF NOT EXISTS matter_confirmations (
      processName TEXT NOT NULL,
      matterId TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (processName)
    );

    CREATE TABLE IF NOT EXISTS entries_cache (
      id TEXT PRIMARY KEY,
      matterId TEXT,
      primaryProcess TEXT NOT NULL DEFAULT '',
      startedAt TEXT NOT NULL,
      endedAt TEXT NOT NULL,
      billableSeconds INTEGER NOT NULL DEFAULT 0,
      isBillable INTEGER NOT NULL DEFAULT 1,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const insertEventStmt = raw.prepare(`
    INSERT OR IGNORE INTO events
      (idempotencyKey, occurredAt, matterId, agentInstanceId, durationSeconds,
       processName, windowTitle, windowTitleHash, hadInput, hadInputInActiveWindow,
       isIdle, isPausedByUser, powerState, agentVersion, activityPolicyVersion)
    VALUES
      (@idempotencyKey, @occurredAt, @matterId, @agentInstanceId, @durationSeconds,
       @processName, @windowTitle, @windowTitleHash, @hadInput, @hadInputInActiveWindow,
       @isIdle, @isPausedByUser, @powerState, @agentVersion, @activityPolicyVersion)
  `);

  const getUnsyncedStmt = raw.prepare(`
    SELECT * FROM events WHERE synced = 0 AND attempts < 5 ORDER BY occurredAt ASC LIMIT ?
  `);

  const upsertMatterStmt = raw.prepare(`
    INSERT INTO matters_cache (id, name, clientId, clientName, archived, matchPatterns, updatedAt)
    VALUES (@id, @name, @clientId, @clientName, @archived, @matchPatterns, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      clientId = excluded.clientId,
      clientName = excluded.clientName,
      archived = excluded.archived,
      matchPatterns = excluded.matchPatterns,
      updatedAt = excluded.updatedAt
  `);

  const getActiveMattersStmt = raw.prepare(`
    SELECT * FROM matters_cache WHERE archived = 0 ORDER BY name ASC
  `);

  const markArchivedStmt = raw.prepare(`
    UPDATE matters_cache SET archived = 1 WHERE id = ?
  `);

  const upsertCachedEntryStmt = raw.prepare(`
    INSERT INTO entries_cache (id, matterId, primaryProcess, startedAt, endedAt, billableSeconds, isBillable, description, status, updatedAt)
    VALUES (@id, @matterId, @primaryProcess, @startedAt, @endedAt, @billableSeconds, @isBillable, @description, @status, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      matterId = excluded.matterId,
      primaryProcess = excluded.primaryProcess,
      startedAt = excluded.startedAt,
      endedAt = excluded.endedAt,
      billableSeconds = excluded.billableSeconds,
      isBillable = excluded.isBillable,
      description = excluded.description,
      status = excluded.status,
      updatedAt = excluded.updatedAt
  `);

  const recordConfirmationStmt = raw.prepare(`
    INSERT INTO matter_confirmations (processName, matterId, count)
    VALUES (@processName, @matterId, 1)
    ON CONFLICT(processName) DO UPDATE SET
      matterId = CASE WHEN excluded.matterId = matter_confirmations.matterId THEN matter_confirmations.matterId ELSE excluded.matterId END,
      count = CASE WHEN excluded.matterId = matter_confirmations.matterId THEN matter_confirmations.count + 1 ELSE 1 END
  `);

  const getLearnedMatterStmt = raw.prepare(`
    SELECT matterId FROM matter_confirmations WHERE processName = ? AND count >= 3
  `);

  return {
    raw,

    insertEvent(event: LocalEvent): void {
      insertEventStmt.run({
        ...event,
        occurredAt: event.occurredAt.toISOString(),
        hadInput: event.hadInput ? 1 : 0,
        hadInputInActiveWindow: event.hadInputInActiveWindow ? 1 : 0,
        isIdle: event.isIdle ? 1 : 0,
        isPausedByUser: event.isPausedByUser ? 1 : 0,
      });
    },

    getUnsyncedEvents(limit: number): LocalEventRow[] {
      return getUnsyncedStmt.all(limit) as LocalEventRow[];
    },

    countUnsyncedEvents(): number {
      const row = raw.prepare("SELECT COUNT(*) as n FROM events WHERE synced = 0").get() as { n: number };
      return row.n;
    },

    markSynced(idempotencyKeys: string[]): void {
      const update = raw.prepare(`UPDATE events SET synced = 1 WHERE idempotencyKey = ?`);
      const batch = raw.transaction((keys: string[]) => {
        for (const key of keys) update.run(key);
      });
      batch(idempotencyKeys);
    },

    incrementAttempts(idempotencyKeys: string[]): void {
      const update = raw.prepare(`UPDATE events SET attempts = attempts + 1 WHERE idempotencyKey = ?`);
      const batch = raw.transaction((keys: string[]) => {
        for (const key of keys) update.run(key);
      });
      batch(idempotencyKeys);
    },

    purgeOldEvents(retentionDays: number): void {
      const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
      raw.prepare(`DELETE FROM events WHERE synced = 1 AND occurredAt < ?`).run(cutoff);
    },

    upsertMatter(matter: LocalMatter): void {
      upsertMatterStmt.run({ ...matter, archived: matter.archived ? 1 : 0, matchPatterns: JSON.stringify(matter.matchPatterns) });
    },

    getActiveMatters(): LocalMatter[] {
      type Row = Omit<LocalMatter, "archived" | "matchPatterns"> & { archived: number; matchPatterns: string };
      const rows = getActiveMattersStmt.all() as Row[];
      return rows.map((r) => ({ ...r, archived: r.archived === 1, matchPatterns: JSON.parse(r.matchPatterns) as string[] }));
    },

    markMatterArchived(id: string): void {
      markArchivedStmt.run(id);
    },

    upsertCachedEntry(entry: CachedEntry): void {
      upsertCachedEntryStmt.run({ ...entry, isBillable: entry.isBillable ? 1 : 0 });
    },

    getCachedEntriesForDay(date: string): CachedEntry[] {
      const dayStart = `${date}T00:00:00.000Z`;
      const dayEnd = `${date}T23:59:59.999Z`;
      type Row = Omit<CachedEntry, "isBillable"> & { isBillable: number };
      const rows = raw.prepare(`SELECT * FROM entries_cache WHERE startedAt >= ? AND startedAt <= ? ORDER BY startedAt ASC`).all(dayStart, dayEnd) as Row[];
      return rows.map(r => ({ ...r, isBillable: r.isBillable === 1 }));
    },

    purgeOldCachedEntries(retentionDays: number): void {
      const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
      raw.prepare(`DELETE FROM entries_cache WHERE startedAt < ?`).run(cutoff);
    },

    recordMatterConfirmation(processName: string, matterId: string): void {
      recordConfirmationStmt.run({ processName, matterId });
    },

    getLearnedMatter(processName: string): string | null {
      const row = getLearnedMatterStmt.get(processName) as { matterId: string } | undefined;
      return row?.matterId ?? null;
    },

    close(): void {
      raw.close();
    },
  };
}
