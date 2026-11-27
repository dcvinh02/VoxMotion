import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { searchText, type LogEvent, type LogPage, type LogQuery, type NewLogEvent } from './events';

const SCHEMA_VERSION = 1;
const MAX_LIMIT = 1000;
const EXPORT_PAGE = 500;

interface Row {
  id: number;
  time: string;
  level: string;
  category: string;
  project_id: string | null;
  message: string;
  data: string | null;
  duration_ms: number | null;
  cost_usd: number | null;
}

/** Log events in SQLite (logs/voxmotion-log.db). Main process only. */
export class LogStore {
  private db: DatabaseSync;

  constructor(readonly file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        time TEXT NOT NULL,
        ts INTEGER NOT NULL,
        level TEXT NOT NULL,
        category TEXT NOT NULL,
        project_id TEXT,
        message TEXT NOT NULL,
        data TEXT,
        duration_ms REAL,
        cost_usd REAL,
        search TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
      CREATE INDEX IF NOT EXISTS events_level ON events (level, ts);
      CREATE INDEX IF NOT EXISTS events_category ON events (category, ts);
      CREATE INDEX IF NOT EXISTS events_project ON events (project_id, ts);
      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
  }

  insert(event: NewLogEvent): number {
    const data =
      event.data === null || event.data === undefined ? null : JSON.stringify(event.data);
    const result = this.db
      .prepare(
        `INSERT INTO events (time, ts, level, category, project_id, message, data, duration_ms, cost_usd, search)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.time,
        Date.parse(event.time),
        event.level,
        event.category,
        event.projectId,
        event.message,
        data,
        event.durationMs,
        event.costUsd,
        searchText(`${event.message} ${data ?? ''} ${event.projectId ?? ''}`),
      );
    return Number(result.lastInsertRowid);
  }

  query(query: LogQuery = {}): LogPage {
    const { clause, params } = buildWhere(query);
    const limit = Math.min(Math.max(1, query.limit ?? 200), MAX_LIMIT);
    const offset = Math.max(0, query.offset ?? 0);
    const total = Number(
      (
        this.db.prepare(`SELECT COUNT(*) AS n FROM events ${clause}`).get(...params) as {
          n: number;
        }
      ).n,
    );
    const rows = this.db
      .prepare(`SELECT * FROM events ${clause} ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as unknown as Row[];
    return { total, events: rows.map(toEvent) };
  }

  /** Every event matching the query, oldest first (for export). */
  *iterate(query: Omit<LogQuery, 'limit' | 'offset'> = {}): Generator<LogEvent> {
    const { clause, params } = buildWhere(query);
    const statement = this.db.prepare(
      `SELECT * FROM events ${clause} ORDER BY ts ASC, id ASC LIMIT ? OFFSET ?`,
    );
    for (let offset = 0; ; offset += EXPORT_PAGE) {
      const rows = statement.all(...params, EXPORT_PAGE, offset) as unknown as Row[];
      for (const row of rows) yield toEvent(row);
      if (rows.length < EXPORT_PAGE) break;
    }
  }

  projects(): string[] {
    const rows = this.db
      .prepare(
        'SELECT DISTINCT project_id AS p FROM events WHERE project_id IS NOT NULL ORDER BY p',
      )
      .all() as { p: string }[];
    return rows.map((r) => r.p);
  }

  /** Deletes events older than `before` (ISO time), or everything when omitted. */
  clear(before?: string): number {
    const result = before
      ? this.db.prepare('DELETE FROM events WHERE ts < ?').run(Date.parse(before))
      : this.db.prepare('DELETE FROM events').run();
    return Number(result.changes);
  }

  count(): number {
    return Number((this.db.prepare('SELECT COUNT(*) AS n FROM events').get() as { n: number }).n);
  }

  close(): void {
    if (this.db.isOpen) this.db.close();
  }
}

function buildWhere(query: LogQuery): { clause: string; params: SQLInputValue[] } {
  const where: string[] = [];
  const params: SQLInputValue[] = [];
  if (query.levels?.length) {
    where.push(`level IN (${query.levels.map(() => '?').join(',')})`);
    params.push(...query.levels);
  }
  if (query.categories?.length) {
    where.push(`category IN (${query.categories.map(() => '?').join(',')})`);
    params.push(...query.categories);
  }
  if (query.projectId !== undefined) {
    if (query.projectId === null) where.push('project_id IS NULL');
    else {
      where.push('project_id = ?');
      params.push(query.projectId);
    }
  }
  if (query.from) {
    where.push('ts >= ?');
    params.push(Date.parse(query.from));
  }
  if (query.to) {
    where.push('ts <= ?');
    params.push(Date.parse(query.to));
  }
  for (const word of searchText(query.search ?? '')
    .split(/\s+/)
    .filter(Boolean)) {
    where.push("search LIKE ? ESCAPE '\\'");
    params.push(`%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

function toEvent(row: Row): LogEvent {
  return {
    id: row.id,
    time: row.time,
    level: row.level as LogEvent['level'],
    category: row.category as LogEvent['category'],
    projectId: row.project_id,
    message: row.message,
    data: row.data === null ? null : (JSON.parse(row.data) as unknown),
    durationMs: row.duration_ms,
    costUsd: row.cost_usd,
  };
}
