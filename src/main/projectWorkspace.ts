import { randomUUID } from 'node:crypto';
import {
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { AppError } from '@core/errors';
import { migrateProject } from '@core/project/migrate';
import type { Project } from '@core/project/schema';
import type { ProjectCard } from '@core/project/workspace';

const namePattern = /^\d{4}-\d{2}-\d{2}_[\p{L}\p{N}_-]+$/u;
const areas = ['projects', 'demo-projects', 'trash'] as const;
const retention = 30 * 86400000;

export function projectLocation(root: string, file: string) {
  const folder = basename(dirname(file));
  const area = basename(dirname(dirname(file)));
  if (
    !areas.some((candidate) => candidate === area) ||
    !namePattern.test(folder) ||
    file !== join(root, area, folder, 'project.json') ||
    realpathSync(dirname(file)) !== join(realpathSync(root), area, folder)
  )
    throw new AppError('fileCorrupt', 'Invalid project location');
  return { folder, area: area as (typeof areas)[number] };
}

function parse(file: string) {
  if (!lstatSync(file).isFile()) throw new AppError('fileCorrupt', 'Invalid project file');
  return migrateProject(JSON.parse(readFileSync(file, 'utf8')));
}

export function atomicProjectFile(file: string, project: unknown) {
  const temp = join(dirname(file), '.project-' + randomUUID() + '.tmp');
  try {
    writeFileSync(temp, JSON.stringify(project, null, 2), { flag: 'wx' });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function readProjectBackup(file: string) {
  try {
    return { project: parse(file), recovered: false };
  } catch (error) {
    if (error instanceof AppError && error.kind === 'unsupportedFormat') throw error;
    if (!existsSync(file + '.bak')) throw error;
    return { project: parse(file + '.bak'), recovered: true };
  }
}

export function saveProjectBackup(file: string, project: Project) {
  const checked = migrateProject(project);
  atomicProjectFile(file, checked);
  atomicProjectFile(file + '.bak', checked);
}

export function readTimelineCheckpoint(file: string, project: Project) {
  try {
    const checkpoint = parse(file + '.cut');
    if (checkpoint.meta.updatedAt === project.meta.updatedAt) return checkpoint;
  } catch {
    /* Missing or damaged draft falls back to the saved project. */
  }
}
export function listProjects(root: string): ProjectCard[] {
  return areas
    .flatMap((area) => {
      const path = join(root, area);
      if (!existsSync(path)) return [];
      return readdirSync(path, { withFileTypes: true }).flatMap<ProjectCard>((entry) => {
        if (!entry.isDirectory() || !namePattern.test(entry.name)) return [];
        const file = join(path, entry.name, 'project.json');
        try {
          projectLocation(root, file);
        } catch {
          return [];
        }
        const trashedAt = area === 'trash' ? readTrash(file)?.date : undefined;
        try {
          const { project, recovered } = readProjectBackup(file);
          const cover = project.assets.find(
            (asset) => asset.type === 'image' && /\.(png|jpg|jpeg|webp)$/i.test(asset.file),
          );
          const coverPath = cover && resolve(dirname(file), cover.file);
          let data: string | undefined;
          try {
            if (
              coverPath &&
              realpathSync(coverPath).startsWith(realpathSync(dirname(file)) + sep) &&
              statSync(coverPath).size <= 160000
            ) {
              const ext = coverPath.split('.').at(-1)?.toLowerCase();
              data =
                'data:image/' +
                (ext === 'jpg' ? 'jpeg' : ext) +
                ';base64,' +
                readFileSync(coverPath).toString('base64');
            }
          } catch {
            /* Some projects use a generated cover. */
          }
          return [
            {
              file,
              area,
              title: project.meta.title,
              date: project.meta.updatedAt,
              status: project.exports.length ? 'exported' : project.script.status,
              costUsd: project.meta.costUsd,
              cover: data,
              recovered,
              trashedAt,
              editable: !!project.script.promptVersion,
            } satisfies ProjectCard,
          ];
        } catch {
          return [
            {
              file,
              area,
              title: entry.name,
              date: statSync(dirname(file)).mtime.toISOString(),
              status: 'damaged',
              trashedAt,
            } satisfies ProjectCard,
          ];
        }
      });
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

function readTrash(file: string) {
  try {
    const value = JSON.parse(readFileSync(join(dirname(file), '.trash.json'), 'utf8'));
    if (
      ['projects', 'demo-projects'].includes(value.area) &&
      Number.isFinite(Date.parse(value.date))
    )
      return value as { area: 'projects' | 'demo-projects'; date: string };
  } catch {
    /* Keep entries with missing metadata recoverable. */
  }
}
export function moveProject(root: string, file: string, restore: boolean, now = new Date()) {
  const { folder, area } = projectLocation(root, file);
  if ((area === 'trash') !== restore) throw new AppError('fileCorrupt', 'Invalid project move');
  const marker = join(dirname(file), '.trash.json');
  const targetArea = restore ? (readTrash(file)?.area ?? 'projects') : 'trash';
  const target = join(root, targetArea, folder);
  mkdirSync(dirname(target), { recursive: true });
  if (existsSync(target) || realpathSync(dirname(target)) !== join(realpathSync(root), targetArea))
    throw new AppError('fileCorrupt', 'Project destination already exists or is invalid');
  if (!restore) writeFileSync(marker, JSON.stringify({ area, date: now.toISOString() }));
  renameSync(dirname(file), target);
  if (restore) rmSync(join(target, '.trash.json'), { force: true });
  return join(target, 'project.json');
}

export function cleanProjectTrash(root: string, now = new Date()) {
  const path = join(root, 'trash');
  if (!existsSync(path)) return 0;
  let count = 0;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (!entry.isDirectory() || !namePattern.test(entry.name)) continue;
    const file = join(path, entry.name, 'project.json');
    projectLocation(root, file);
    const marker = readTrash(file);
    // Trash containing paid or imported audio is kept until the user confirms permanent deletion.
    if (!marker || now.getTime() - Date.parse(marker.date) < retention) continue;
    let project: Project;
    try {
      project = readProjectBackup(file).project;
    } catch {
      continue;
    }
    const assetFolder = join(dirname(file), 'assets');
    const hasAudioFiles =
      existsSync(assetFolder) &&
      readdirSync(assetFolder, { recursive: true }).some((name) =>
        /\.(wav|mp3|flac|m4a|ogg|aac|opus|aiff?)$/i.test(String(name)),
      );
    if (
      hasAudioFiles ||
      project.script.voices?.length ||
      project.assets.some((asset) => asset.type === 'audio')
    )
      continue;
    rmSync(dirname(file), { recursive: true, force: true });
    count++;
  }
  return count;
}

export function copyProject(source: string, target: string, duplicate = false) {
  const { project: saved } = readProjectBackup(source);
  const project = readTimelineCheckpoint(source, saved) ?? saved;
  const input = realpathSync(dirname(source));
  const output = resolve(target);
  const captured = new Set([
    ...project.assets.map((asset) => asset.file),
    ...(project.script.voices ?? []).map((voice) => voice.file),
    ...(!duplicate ? project.exports.map((item) => item.file) : []),
  ]);
  if (!duplicate)
    for (const item of project.exports)
      for (const ext of ['.srt', '.vtt']) {
        const sidecar = item.file.replace(/\.mp4$/i, ext);
        if (sidecar !== item.file && existsSync(resolve(input, sidecar))) captured.add(sidecar);
      }
  const staging = output + '.partial-' + randomUUID();
  if (
    existsSync(output) ||
    realpathSync(dirname(output)).startsWith(input + sep) ||
    realpathSync(dirname(output)) === input
  )
    throw new AppError('fileCorrupt', 'Choose a new destination outside the project');
  mkdirSync(staging);
  try {
    for (const file of captured) {
      const from = resolve(input, file);
      const to = resolve(staging, file);
      if (
        !from.startsWith(input + sep) ||
        !to.startsWith(staging + sep) ||
        realpathSync(from) !== from ||
        !lstatSync(from).isFile()
      )
        throw new AppError('fileCorrupt', 'Project resource is missing or outside the project');
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to, constants.COPYFILE_EXCL);
    }
    if (duplicate) {
      const date = new Date().toISOString();
      project.meta = { ...project.meta, id: randomUUID(), createdAt: date, updatedAt: date };
      project.exports = [];
    }
    saveProjectBackup(join(staging, 'project.json'), project);
    const sceneDraft = source + '.scenes';
    if (existsSync(sceneDraft) && lstatSync(sceneDraft).isFile())
      copyFileSync(sceneDraft, join(staging, 'project.json.scenes'), constants.COPYFILE_EXCL);

    renameSync(staging, output);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  return join(output, 'project.json');
}

export function nextProjectFolder(root: string) {
  return join(root, 'projects', new Date().toISOString().slice(0, 10) + '_script-' + randomUUID());
}
