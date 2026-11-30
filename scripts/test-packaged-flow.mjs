// Apply outbound network restrictions only to the throwaway QA process tree.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const executable = process.env.VOXMOTION_QA_EXECUTABLE;
if (!executable) throw new Error('Set VOXMOTION_QA_EXECUTABLE to the QA build');
const home = mkdtempSync(join(tmpdir(), 'vox-offline-'));
try {
  let launcher = executable;
  if (process.platform === 'darwin') {
    launcher = join(home, 'offline-qa');
    // The outer seatbelt also covers renderer children. Chromium cannot nest its own sandbox here.
    writeFileSync(
      launcher,
      `#!/bin/sh
exec /usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network-outbound (remote ip "*:*"))(allow network-outbound (remote ip "localhost:*"))' "$VOX_QA_BINARY" --no-sandbox "$@"
`,
      { mode: 0o700 },
    );
  }
  const child = spawnSync(process.execPath, [resolve('scripts/test-main-flow.mjs')], {
    stdio: 'inherit',
    env: { ...process.env, VOX_QA_BINARY: executable, VOXMOTION_QA_EXECUTABLE: launcher },
  });
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} finally {
  rmSync(home, { recursive: true, force: true });
}
