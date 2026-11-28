import { SFX_KINDS } from '@core/project/audio';
import { FONT_ID } from '@core/textStyles';
import { AppError } from '@core/errors';
import { subtitleSchema } from '@core/project/subtitles';
import { listTypography, readFont } from './typographyLibrary';
import {
  appendFileSync,
  copyFileSync,
  readdirSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { renderDemoMusic } from '@audio/wav';
import { searchText } from '@logging/events';
import { createDemoProject, DEMO_MUSIC_FILE, DEMO_SECONDS } from '@core/project/demo';
import { formatSlug, VIDEO_FORMATS, type VideoFormat } from '@core/project/formats';
import { migrateProject } from '@core/project/migrate';
import type { AppSettings } from '@core/settings';
import type { ExportRecord, Project } from '@core/project/schema';

export const PROJECT_FILE = 'project.json';
export const RUN_LOG_FILE = 'run-log.jsonl';

/** "Video mẫu kiểm tra dựng" → "video-mau-kiem-tra-dung" (no accents, lower case). */
export function slugify(text: string): string {
  return searchText(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(tmp, file);
}

export interface DemoProjectFolder {
  dir: string;
  projectFile: string;
  project: Project;
}

/**
 * The demo project for today, in <data>/demo-projects/<YYYY-MM-DD>_<name>/ (SPEC 10): project.json,
 * a copy of every asset it uses, exported videos and a run log. Reused for every format that day.
 */
export function prepareDemoProject(
  dataDir: string,
  format: VideoFormat,
  now: Date = new Date(),
  paperSettings?: Pick<AppSettings, 'paper' | 'paperIntensity' | 'customPapers'> &
    Partial<Pick<AppSettings, 'subtitlePreference' | 'loudness'>>,
  mock = false,
): DemoProjectFolder {
  const base = createDemoProject(format, now, mock ? 'demo-engine-mock' : undefined);
  base.meta.mock = mock;
  const day = now.toISOString().slice(0, 10);
  const dir = join(
    dataDir,
    'demo-projects',
    `${day}_${slugify(base.meta.title)}${mock ? '-mock' : ''}`,
  );
  const projectFile = join(dir, PROJECT_FILE);
  let project: Project;
  if (existsSync(projectFile)) {
    const saved = migrateProject(JSON.parse(readFileSync(projectFile, 'utf8')));
    project = {
      ...saved,
      settings: { ...saved.settings, format },
      meta: { ...saved.meta, mock, updatedAt: now.toISOString() },
    };
  } else {
    project = base;
  }
  if (paperSettings) {
    const { paper, paperIntensity, customPapers } = paperSettings;
    project.settings = {
      ...project.settings,
      paper,
      paperIntensity,
      customPapers,
      loudness: paperSettings.loudness ?? project.settings.loudness,
    };
  }
  const sampleTrack = base.timeline.tracks.find(({ id }) => id === 'track-subtitles');
  if (
    sampleTrack &&
    !project.timeline.tracks.some(({ kind, id }) => kind === 'subtitles' || id === sampleTrack.id)
  )
    project.timeline.tracks.push(sampleTrack);
  const preference = paperSettings?.subtitlePreference;
  const sampleClip = project.timeline.tracks
    .flatMap(({ clips }) => clips)
    .find(({ id, track }) => id === 'demo-subtitles' && track === 'subtitles');
  if (preference && sampleClip?.props.subtitles !== undefined) {
    const existing = subtitleSchema.parse(sampleClip.props.subtitles);
    if (FONT_ID.test(preference.font)) {
      const font = listTypography(dataDir).fonts.find(({ id }) => id === preference.font);
      if (!font) throw new AppError('fileNotFound', 'Subtitle font is missing from the library');
      const file = `assets/${font.file}`;
      const absolute = join(dir, file);
      mkdirSync(dirname(absolute), { recursive: true });
      if (!existsSync(absolute))
        writeFileSync(absolute, Buffer.from(readFont(dataDir, font.id), 'base64'));
      const assetId = `subtitle-font-${font.id}`;
      if (!project.assets.some(({ id }) => id === assetId))
        project.assets.push({
          id: assetId,
          type: 'font',
          file,
          name: font.name,
          source: 'Local library',
          license: '',
        });
      sampleClip.assetRef = assetId;
    } else sampleClip.assetRef = null;
    sampleClip.props.subtitles = { ...existing, ...preference };
  }
  const music = join(dir, DEMO_MUSIC_FILE);
  if (!existsSync(music)) {
    mkdirSync(dirname(music), { recursive: true });
    writeFileSync(music, renderDemoMusic(DEMO_SECONDS));
  }
  for (const kind of SFX_KINDS) {
    if (project.assets.some((asset) => asset.audio?.sfx === kind)) continue;
    const group = join(dataDir, 'library', 'audio', 'sfx', kind);
    if (!existsSync(group)) continue;
    const sample = readdirSync(group, { withFileTypes: true })
      .filter((file) => file.isFile() && /\.(wav|mp3|m4a|aac|ogg|flac)$/iu.test(file.name))
      .map(({ name }) => name)
      .sort()[0];
    if (!sample) continue;
    const id = `library-sfx-${kind}`;
    if (project.assets.some((asset) => asset.id === id)) continue;
    const file = `assets/${id}${extname(sample).toLowerCase()}`;
    copyFileSync(join(group, sample), join(dir, file));
    project.assets.push({
      id,
      type: 'audio',
      name: sample,
      file,
      source: 'Local library',
      license: '',
      audio: { sfx: kind },
    });
  }
  writeJson(projectFile, project);
  return { dir, projectFile, project };
}

export const exportFileFor = (dir: string, format: VideoFormat) =>
  join(dir, 'exports', `video-${formatSlug(format)}.mp4`);

/** Records a finished export in project.json (one record per format, newest wins). */
export function recordExport(
  folder: DemoProjectFolder,
  format: VideoFormat,
  now: Date = new Date(),
): Project {
  const project = migrateProject(JSON.parse(readFileSync(folder.projectFile, 'utf8')));
  const size = VIDEO_FORMATS[format];
  const record: ExportRecord = {
    id: `export-${formatSlug(format)}`,
    format,
    file: `exports/video-${formatSlug(format)}.mp4`,
    createdAt: now.toISOString(),
    width: size.width,
    height: size.height,
    durationInFrames: project.timeline.durationInFrames,
    fps: project.timeline.fps,
  };
  const next: Project = {
    ...project,
    exports: [...project.exports.filter((e) => e.format !== format), record],
    meta: { ...project.meta, updatedAt: now.toISOString() },
  };
  writeJson(folder.projectFile, next);
  return next;
}

/** Appends one line to the demo's run log (what ran, how long, how it ended). */
export function appendRunLog(
  dir: string,
  entry: Record<string, unknown>,
  now: Date = new Date(),
): void {
  appendFileSync(
    join(dir, RUN_LOG_FILE),
    `${JSON.stringify({ time: now.toISOString(), ...entry })}\n`,
    'utf8',
  );
}
