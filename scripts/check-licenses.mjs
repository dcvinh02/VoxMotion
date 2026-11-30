#!/usr/bin/env node
/**
 * Checks the licenses of installed packages.
 * - Packages shipped inside the app (production dependencies) must use a license on ALLOWED.
 * - No package at all (including build tools) may use GPL/AGPL/SSPL.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ALLOWED = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'CC0-1.0',
  'Unlicense',
  'BlueOak-1.0.0',
  // SIL Open Font License: free to bundle fonts with software.
  'OFL-1.1',
]);
const FORBIDDEN = /\b(A?GPL|SSPL)\b/i;

/**
 * Packages reviewed by hand whose license is not a plain SPDX id. Each must also be described in
 * LICENSES.md. Remotion is required by SPEC 2: free for individuals and teams of up to 3 people.
 */
const REVIEWED = [
  {
    match: /^argparse$/,
    license: 'Python-2.0',
    why: 'PSF terms shipped with argparse via electron-updater',
  },
  {
    match: /^(remotion|@remotion\/.+)$/,
    license: 'SEE LICENSE IN LICENSE.md',
    why: 'Remotion License (SPEC 2)',
  },
];
const isReviewed = (name, license) =>
  REVIEWED.some((r) => r.match.test(name) && r.license === license);

const root = join(import.meta.dirname, '..');

function licenseOf(dir) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  let license = pkg.license ?? pkg.licenses;
  if (Array.isArray(license)) license = license.map((l) => l.type ?? l).join(' OR ');
  if (license && typeof license === 'object') license = license.type;
  return { name: pkg.name, version: pkg.version, license: String(license ?? 'UNKNOWN') };
}

/** Accepts "MIT", "(MIT OR Apache-2.0)" and similar SPDX expressions. */
function isAllowed(expression) {
  const cleaned = expression.replace(/[()]/g, ' ').trim();
  if (/\bOR\b/.test(cleaned)) return cleaned.split(/\bOR\b/).some((part) => isAllowed(part));
  return cleaned.split(/\bAND\b/).every((part) => ALLOWED.has(part.trim()));
}

const tree = JSON.parse(
  execFileSync(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['ls', '--omit=dev', '--all', '--json'],
    {
      cwd: root,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    },
  ),
);
const production = new Set();
(function collect(node) {
  for (const [name, child] of Object.entries(node.dependencies ?? {})) {
    if (production.has(name)) continue;
    production.add(name);
    collect(child);
  }
})(tree);

function* allPackages(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue;
    if (name.startsWith('@')) {
      for (const sub of readdirSync(join(dir, name))) yield* packageAt(join(dir, name, sub));
    } else yield* packageAt(join(dir, name));
  }
}
function* packageAt(dir) {
  if (existsSync(join(dir, 'package.json'))) yield dir;
  yield* allPackages(join(dir, 'node_modules'));
}

const problems = [];
let checked = 0;
for (const dir of allPackages(join(root, 'node_modules'))) {
  const { name, version, license } = licenseOf(dir);
  if (!name) continue;
  checked++;
  if (FORBIDDEN.test(license))
    problems.push(`${name}@${version}: ${license} (not allowed anywhere)`);
  else if (production.has(name) && !isAllowed(license) && !isReviewed(name, license))
    problems.push(`${name}@${version}: ${license} (not allowed in the app)`);
}

if (problems.length > 0) {
  console.error('License check failed:');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`licenses: OK (${checked} packages checked, ${production.size} shipped with the app).`);
