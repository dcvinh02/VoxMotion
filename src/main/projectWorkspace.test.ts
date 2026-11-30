import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { PROJECT_SCHEMA_VERSION } from '@core/project/schema';
import { createDemoProject } from '@core/project/demo';
import {
  atomicProjectFile,
  cleanProjectTrash,
  copyProject,
  listProjects,
  moveProject,
  nextProjectFolder,
  readProjectBackup,
  readTimelineCheckpoint,
  saveProjectBackup,
} from './projectWorkspace';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'vox-projects-'));
  mkdirSync(join(root, 'projects'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function fixture() {
  const dir = nextProjectFolder(root);
  const file = join(dir, 'project.json');
  const project = createDemoProject('1:1');
  project.script.promptVersion = 'script-v1';
  mkdirSync(dir);
  saveProjectBackup(file, project);
  return { file, dir, project };
}

it('recovers the latest snapshot and reloads a checkpoint in a fresh read', () => {
  const { file, project } = fixture();
  project.meta.title = 'Saved before interruption';
  saveProjectBackup(file, project);
  atomicProjectFile(file + '.cut', {
    ...project,
    settings: { ...project.settings, paper: 'kraft' },
  });
  writeFileSync(file, '{"interrupted":');
  const restored = readProjectBackup(file);
  expect(restored.recovered).toBe(true);
  expect(restored.project.meta.title).toBe('Saved before interruption');
  expect(readTimelineCheckpoint(file, restored.project)?.settings.paper).toBe('kraft');
  expect(listProjects(root)[0]?.recovered).toBe(true);
});

it('packages relative assets, migrates metadata and reopens from another data folder', () => {
  const { file, dir, project } = fixture();
  for (const asset of project.assets) {
    const path = join(dir, asset.file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, asset.id);
  }
  writeFileSync(file, JSON.stringify({ ...project, schemaVersion: 5 }));
  const packageFile = copyProject(file, join(root, 'portable'));
  const other = join(root, 'another-machine');
  mkdirSync(join(other, 'projects'), { recursive: true });
  const loaded = copyProject(packageFile, nextProjectFolder(other), true);
  const reopened = readProjectBackup(loaded).project;
  expect(reopened.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
  expect(reopened.meta.id).not.toBe(project.meta.id);
  expect(reopened.timeline).toEqual(project.timeline);
  for (const asset of reopened.assets)
    expect(readFileSync(join(dirname(loaded), asset.file), 'utf8')).toBe(asset.id);
  expect(listProjects(other)[0]?.file).toBe(loaded);
});

it('restores trash and only purges expired projects without audio', () => {
  const old = new Date('2026-01-01T00:00:00Z');
  const now = new Date('2026-02-01T00:00:00Z');
  const first = fixture();
  const safe = {
    ...first.project,
    assets: [],
    timeline: { ...first.project.timeline, tracks: [] },
  };
  saveProjectBackup(first.file, safe);
  const trash = moveProject(root, first.file, false, old);
  expect(existsSync(first.file)).toBe(false);
  expect(listProjects(root)[0]?.area).toBe('trash');
  expect(moveProject(root, trash, true)).toBe(first.file);
  const expired = moveProject(root, first.file, false, old);
  const paid = fixture();
  paid.project.assets.push({
    id: 'paid-audio',
    file: 'assets/voice.wav',
    type: 'audio',
    name: 'Voice',
    source: '',
    license: '',
  });
  saveProjectBackup(paid.file, paid.project);
  const kept = moveProject(root, paid.file, false, old);
  expect(cleanProjectTrash(root, now)).toBe(1);
  expect(existsSync(expired)).toBe(false);
  expect(existsSync(kept)).toBe(true);
});
