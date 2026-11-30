// The native Mac builds produce the same metadata filename for different architectures.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import yaml from 'js-yaml';

const [armFile, intelFile, output] = process.argv.slice(2);
if (!output) throw new Error('Expected Apple Silicon manifest, Intel manifest and output path');
async function verifiedManifest(file) {
  const manifest = yaml.load(await readFile(file, 'utf8'));
  if (!Array.isArray(manifest.files) || !manifest.files.length)
    throw new Error('Missing files in ' + file);
  for (const entry of manifest.files) {
    if (basename(entry.url) !== entry.url) throw new Error('Unexpected artifact path');
    const hash = createHash('sha512');
    let size = 0;
    for await (const chunk of createReadStream(join(dirname(file), entry.url))) {
      hash.update(chunk);
      size += chunk.length;
    }
    if (hash.digest('base64') !== entry.sha512 || size !== entry.size)
      throw new Error('Artifact mismatch: ' + entry.url);
  }
  return manifest;
}
const [arm, intel] = await Promise.all([verifiedManifest(armFile), verifiedManifest(intelFile)]);
if (arm.version !== intel.version || arm.releaseNotes !== intel.releaseNotes)
  throw new Error('Release versions or notes differ');
const files = [...arm.files, ...intel.files];
if (new Set(files.map((x) => x.url)).size !== files.length)
  throw new Error('Conflicting artifact names');
await writeFile(output, yaml.dump({ ...intel, files }, { lineWidth: -1 }));
