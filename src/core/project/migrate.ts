import { AppError } from '../errors';
import { PROJECT_SCHEMA_VERSION, ProjectSchema, timelineProblems, type Project } from './schema';

type Raw = Record<string, unknown>;

/**
 * Migrations, keyed by the version they upgrade FROM. Each one takes the raw JSON of that
 * version and returns the raw JSON of the next. Never edit a published migration; add a new one.
 */
const MIGRATIONS: Record<number, (raw: Raw) => Raw> = {
  1: (raw) => ({ ...raw, schemaVersion: 2 }),
  2: (raw) => ({ ...raw, schemaVersion: 3 }),
  3: (raw) => ({ ...raw, schemaVersion: 4 }),
  4: (raw) => ({ ...raw, schemaVersion: 5 }),
  5: (raw) => ({ ...raw, schemaVersion: 6 }),
  // 0 → 1: pre-release files had no schemaVersion and stored the length in seconds.
  0: (raw) => {
    const timeline = (raw.timeline ?? {}) as Raw;
    const fps = typeof timeline.fps === 'number' ? timeline.fps : 30;
    const seconds = typeof timeline.durationSec === 'number' ? timeline.durationSec : undefined;
    const { durationSec: _drop, ...rest } = timeline;
    return {
      ...raw,
      schemaVersion: 1,
      timeline: {
        ...rest,
        fps,
        durationInFrames:
          typeof timeline.durationInFrames === 'number'
            ? timeline.durationInFrames
            : Math.round((seconds ?? 0) * fps),
      },
    };
  },
};

function versionOf(raw: Raw): number {
  const v = raw.schemaVersion;
  return typeof v === 'number' && Number.isInteger(v) ? v : 0;
}

/** Upgrades any supported project JSON to the current version and validates it. */
export function migrateProject(input: unknown): Project {
  if (typeof input !== 'object' || input === null)
    throw new AppError('fileCorrupt', 'Project file is not an object');
  let raw = input as Raw;
  let version = versionOf(raw);
  if (version > PROJECT_SCHEMA_VERSION) {
    throw new AppError(
      'unsupportedFormat',
      `Project was made by a newer VoxMotion (schema ${version})`,
    );
  }
  while (version < PROJECT_SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step)
      throw new AppError('unsupportedFormat', `No migration from project schema ${version}`);
    raw = step(raw);
    version = versionOf(raw);
  }
  return parseProject(raw);
}

/** Validates a current-version project. Throws AppError('fileCorrupt') with the reasons. */
export function parseProject(input: unknown): Project {
  const result = ProjectSchema.safeParse(input);
  if (!result.success) {
    const reasons = result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new AppError('fileCorrupt', `Invalid project: ${reasons.slice(0, 10).join('; ')}`);
  }
  const problems = timelineProblems(result.data);
  if (problems.length)
    throw new AppError('fileCorrupt', `Invalid timeline: ${problems.slice(0, 10).join('; ')}`);
  return result.data;
}
