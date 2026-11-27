import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOG_CATEGORIES, LOG_LEVELS } from './events';
import { FAKE_KEYS } from './__fixtures__/fakeKeys';
import { RotatingFile } from './rotatingFile';
import { LOG_DB_FILE, LOG_TEXT_FILE, LogService } from './service';

let dir: string;
let service: LogService;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'voxmotion-logs-'));
  service = new LogService(dir);
});
afterEach(() => {
  service.close();
  rmSync(dir, { recursive: true, force: true });
});

/** Raw bytes of every log file on disk (database, its journal, text files). */
function everythingOnDisk(): string {
  return readdirSync(dir)
    .map(
      (name) =>
        readFileSync(join(dir, name)).toString('latin1') +
        readFileSync(join(dir, name)).toString('utf8'),
    )
    .join('\n');
}

describe('LogService', () => {
  it('records every kind of event in SQLite and the text file', () => {
    for (const category of LOG_CATEGORIES) {
      service.logger.event({
        category,
        level: 'info',
        message: `${category} happened`,
        projectId: category === 'render' ? 'proj-1' : null,
        durationMs: 42,
        costUsd: category === 'ai' ? 0.01 : null,
      });
    }
    const page = service.query({});
    expect(page.total).toBe(LOG_CATEGORIES.length);
    expect(new Set(page.events.map((e) => e.category))).toEqual(new Set(LOG_CATEGORIES));
    const ai = page.events.find((e) => e.category === 'ai');
    expect(ai).toMatchObject({ message: 'ai happened', durationMs: 42, costUsd: 0.01 });
    const lines = readFileSync(join(dir, LOG_TEXT_FILE), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(LOG_CATEGORIES.length);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ category: 'action' });
  });

  it('filters by level, category, project, time and accent-free search', () => {
    const log = service.logger;
    log.event({
      level: 'error',
      category: 'export',
      message: 'Xuất video thất bại',
      projectId: 'a',
      time: '2026-01-01T10:00:00Z',
    });
    log.event({
      level: 'info',
      category: 'render',
      message: 'Dựng cảnh 1',
      projectId: 'b',
      time: '2026-01-02T10:00:00Z',
    });
    log.event({
      level: 'warn',
      category: 'ai',
      message: 'Gọi AI chậm',
      time: '2026-01-03T10:00:00Z',
    });
    expect(service.query({ levels: ['error'] }).events.map((e) => e.message)).toEqual([
      'Xuất video thất bại',
    ]);
    expect(service.query({ categories: ['render', 'ai'] }).total).toBe(2);
    expect(service.query({ projectId: 'b' }).events[0]?.message).toBe('Dựng cảnh 1');
    expect(service.query({ projectId: null }).events[0]?.message).toBe('Gọi AI chậm');
    expect(service.query({ from: '2026-01-02T00:00:00Z' }).total).toBe(2);
    expect(service.query({ to: '2026-01-01T23:00:00Z' }).total).toBe(1);
    expect(service.query({ search: 'xuat VIDEO' }).total).toBe(1);
    expect(service.query({ search: 'dung canh' }).total).toBe(1);
    expect(service.query({ search: '100%' }).total).toBe(0);
    expect(service.projects()).toEqual(['a', 'b']);
    // Newest first, with paging.
    expect(service.query({ limit: 1 }).events[0]?.message).toBe('Gọi AI chậm');
    expect(service.query({ limit: 1, offset: 2 }).events[0]?.message).toBe('Xuất video thất bại');
  });

  it('never stores an API key, anywhere on disk', () => {
    for (const key of FAKE_KEYS) {
      for (const level of LOG_LEVELS) {
        service.logger.event({
          level,
          category: 'ai',
          message: `request failed for ${key}`,
          data: {
            apiKey: key,
            headers: { Authorization: `Bearer ${key}` },
            note: [`k=${key}`],
            raw: key,
          },
        });
      }
    }
    service.close();
    const disk = everythingOnDisk();
    for (const key of FAKE_KEYS) expect(disk).not.toContain(key);
    service = new LogService(dir);
    expect(service.query({}).total).toBe(FAKE_KEYS.length * LOG_LEVELS.length);
  });

  it('exports matching events oldest first, in both formats, without keys', () => {
    service.logger.event({ category: 'action', message: 'first', time: '2026-01-01T00:00:00Z' });
    service.logger.event({
      category: 'ai',
      message: `second ${FAKE_KEYS[0]}`,
      time: '2026-01-02T00:00:00Z',
      costUsd: 0.5,
    });
    const jsonl = join(dir, 'out.jsonl');
    expect(service.export(jsonl, {}, 'jsonl')).toBe(2);
    const rows = readFileSync(jsonl, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { message: string });
    expect(rows.map((r) => r.message.split(' ')[0])).toEqual(['first', 'second']);
    const txt = join(dir, 'out.txt');
    expect(service.export(txt, { categories: ['ai'] }, 'txt')).toBe(1);
    const text = readFileSync(txt, 'utf8');
    expect(text).toContain('INFO  ai');
    expect(text).toContain('cost=$0.5');
    expect(text + readFileSync(jsonl, 'utf8')).not.toContain(FAKE_KEYS[0]);
  });

  it('clears old events or everything', () => {
    service.logger.event({ category: 'system', message: 'old', time: '2025-01-01T00:00:00Z' });
    service.logger.event({ category: 'system', message: 'new', time: '2026-06-01T00:00:00Z' });
    expect(service.clear('2026-01-01T00:00:00Z')).toBe(1);
    expect(service.query({}).events.map((e) => e.message)).toEqual(['new']);
    expect(service.clear()).toBe(1);
    expect(service.query({}).total).toBe(0);
  });

  it('keeps events in memory while detached and writes them after', () => {
    service.detach();
    service.logger.info('during move');
    expect(service.query({}).total).toBe(0);
    service.attach(dir);
    expect(service.query({}).events[0]?.message).toBe('during move');
  });

  it('creates its files in the logs folder', () => {
    service.logger.info('x');
    expect(existsSync(join(dir, LOG_DB_FILE))).toBe(true);
    expect(existsSync(join(dir, LOG_TEXT_FILE))).toBe(true);
  });
});

describe('RotatingFile', () => {
  it('rotates by size and keeps a fixed number of old files', () => {
    const file = new RotatingFile(join(dir, 'rot.log'), { maxBytes: 300, maxFiles: 2 });
    const event = {
      time: '2026-01-01T00:00:00.000Z',
      level: 'info',
      category: 'system',
      projectId: null,
      message: 'x'.repeat(80),
      data: null,
      durationMs: null,
      costUsd: null,
    } as const;
    for (let i = 0; i < 20; i++) file.write(event);
    const files = file.files();
    expect(files.map((f) => basename(f))).toEqual(['rot.log', 'rot.1.log', 'rot.2.log']);
    for (const f of files) expect(statSync(f).size).toBeLessThanOrEqual(300);
    file.clearRotated();
    expect(file.files()).toHaveLength(1);
  });
});
