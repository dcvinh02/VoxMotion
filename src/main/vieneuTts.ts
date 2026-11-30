import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  VIENEU_SIZE_MB,
  VIENEU_VOICES,
  type VieNeuProgress,
  type VieNeuStatus,
} from '../core/speech/vieneu';
import { AppError } from '../core/errors';
import { ProviderError, type Speech } from '../providers';
import type { WordTime } from '../core/speech/voiceTiming';

const activeInstalls = new Set<string>();

function vieneuRoot(dataDir: string) {
  return join(dataDir, 'cache', 'vieneu-tts');
}

function vieneuVenv(dataDir: string) {
  return join(vieneuRoot(dataDir), 'venv');
}

function vieneuReadyFile(dataDir: string) {
  return join(vieneuRoot(dataDir), 'ready.json');
}

function venvBin(dataDir: string, tool: 'python' | 'pip') {
  const venv = vieneuVenv(dataDir);
  if (process.platform === 'win32') {
    return join(venv, 'Scripts', tool === 'python' ? 'python.exe' : 'pip.exe');
  }
  return join(venv, 'bin', tool);
}

export function findSystemPython(): string | null {
  const candidates =
    process.platform === 'win32'
      ? ['python', 'python3', 'py']
      : ['python3', '/opt/homebrew/bin/python3', '/usr/local/bin/python3', 'python'];
  for (const bin of candidates) {
    try {
      const out = execFileSync(bin, ['--version'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 4000,
      }).toString('utf8');
      if (/Python 3\.(9|1\d)/i.test(out)) return bin;
    } catch {
      /* Try next candidate. */
    }
  }
  return null;
}

export function vieneuStatus(dataDir: string): VieNeuStatus {
  const readyPath = vieneuReadyFile(dataDir);
  const pythonBin = venvBin(dataDir, 'python');
  let installed = false;
  let version: string | undefined;
  if (existsSync(readyPath) && existsSync(pythonBin)) {
    try {
      const meta = JSON.parse(readFileSync(readyPath, 'utf8')) as { version?: string };
      installed = true;
      version = meta.version;
    } catch {
      installed = false;
    }
  }
  return {
    installed,
    installing: activeInstalls.has(dataDir),
    sizeMb: VIENEU_SIZE_MB,
    pythonFound: Boolean(findSystemPython()),
    version,
    voices: VIENEU_VOICES,
  };
}

function runProcess(
  command: string,
  args: string[],
  options: {
    signal?: AbortSignal;
    stdin?: string;
    onLine?: (line: string) => void;
    timeoutMs?: number;
  } = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new AppError('cancelled', 'Cancelled'));
      return;
    }
    const child = spawn(command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve({ stdout, stderr });
    };
    const onAbort = () => {
      child.kill('SIGTERM');
      finish(new AppError('cancelled', 'Cancelled'));
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });
    const timer = options.timeoutMs
      ? setTimeout(() => {
          child.kill('SIGTERM');
          finish(new AppError('unknown', `Timed out running ${command}`));
        }, options.timeoutMs)
      : undefined;

    child.stdout.on('data', (chunk: Buffer) => {
      const str = chunk.toString('utf8');
      stdout += str;
      for (const line of str.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) options.onLine?.(trimmed);
      }
    });
    child.stderr.on('data', (chunk: Buffer) => {
      const str = chunk.toString('utf8');
      stderr += str;
      for (const line of str.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) options.onLine?.(trimmed);
      }
    });
    child.on('error', (error) => finish(error));
    child.on('close', (code) => {
      if (code === 0) finish();
      else finish(new AppError('unknown', stderr.trim().slice(-400) || `Exit code ${code}`));
    });
    if (options.stdin !== undefined) {
      child.stdin.write(options.stdin);
      child.stdin.end();
    } else {
      child.stdin.end();
    }
  });
}

export async function installVieNeu(
  dataDir: string,
  options: { signal?: AbortSignal; onProgress?: (progress: VieNeuProgress) => void } = {},
): Promise<VieNeuStatus> {
  if (activeInstalls.has(dataDir)) {
    throw new AppError('unknown', 'VieNeu-TTS installation is already running');
  }
  const systemPython = findSystemPython();
  if (!systemPython) {
    throw new AppError('unknown', 'Python 3.9+ not found on this computer');
  }
  const root = vieneuRoot(dataDir);
  const venv = vieneuVenv(dataDir);
  activeInstalls.add(dataDir);
  try {
    mkdirSync(root, { recursive: true });
    options.onProgress?.({ phase: 'venv', fraction: 0.08, detail: 'Creating Python environment' });
    await runProcess(systemPython, ['-m', 'venv', venv], {
      signal: options.signal,
      timeoutMs: 120_000,
    });

    const pip = venvBin(dataDir, 'pip');
    let frac = 0.22;
    options.onProgress?.({ phase: 'install', fraction: frac, detail: 'Installing vieneu package' });
    await runProcess(pip, ['install', '--upgrade', '--no-cache-dir', 'vieneu'], {
      signal: options.signal,
      timeoutMs: 600_000,
      onLine: (line) => {
        if (/^(Collecting|Downloading|Installing)/i.test(line)) {
          frac = Math.min(0.84, frac + 0.04);
          options.onProgress?.({ phase: 'install', fraction: frac, detail: line.slice(0, 96) });
        }
      },
    });

    const python = venvBin(dataDir, 'python');
    options.onProgress?.({
      phase: 'verify',
      fraction: 0.9,
      detail: 'Verifying VieNeu-TTS runtime',
    });
    const verified = await runProcess(
      python,
      ['-c', 'import vieneu; print(getattr(vieneu, "__version__", "installed"))'],
      { signal: options.signal, timeoutMs: 60_000 },
    );
    const version = verified.stdout.trim().split(/\r?\n/).at(-1) || 'installed';
    const ready = vieneuReadyFile(dataDir);
    const tmp = ready + '.' + randomUUID();
    writeFileSync(tmp, JSON.stringify({ version, installedAt: new Date().toISOString() }, null, 2));
    renameSync(tmp, ready);
    options.onProgress?.({ phase: 'done', fraction: 1, detail: version });
    return vieneuStatus(dataDir);
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  } finally {
    activeInstalls.delete(dataDir);
  }
}

export function uninstallVieNeu(dataDir: string): VieNeuStatus {
  rmSync(vieneuRoot(dataDir), { recursive: true, force: true });
  return vieneuStatus(dataDir);
}

/**
 * Estimates word-level timestamps proportionally across audio duration when a local TTS
 * engine (such as VieNeu-TTS) does not return timestamps and whisper-cli is absent.
 */
export function estimateProportionalWords(spoken: string, durationMs: number): WordTime[] {
  const tokens = spoken.trim().match(/\S+/gu) ?? [];
  if (!tokens.length) return [];
  const weights = tokens.map((token) => Math.max(1, [...token.replace(/\p{P}/gu, '')].length));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const totalMs = Math.max(100, Math.round(durationMs));
  let cursor = 0;
  return tokens.map((text, idx) => {
    const span = (weights[idx]! / totalWeight) * totalMs;
    const startMs = Math.round(cursor);
    cursor += span;
    const endMs = idx === tokens.length - 1 ? totalMs : Math.max(startMs + 1, Math.round(cursor));
    return { text, startMs, endMs };
  });
}

const SYNTH_SCRIPT = `
import json, sys
from vieneu import Vieneu
payload = json.loads(sys.stdin.read())
tts = Vieneu(precision="int8")
voice_id = payload.get("voice") or "Binh"
voice = None
try:
    voice = tts.get_preset_voice(voice_id)
except Exception:
    voice = None
audio = tts.infer(text=payload["text"], voice=voice) if voice is not None else tts.infer(text=payload["text"])
tts.save(audio, payload["out"])
tts.close()
`;

export async function synthesizeVieNeu(
  dataDir: string,
  input: { text: string; voice: string; language?: string },
): Promise<Speech> {
  const status = vieneuStatus(dataDir);
  if (!status.installed) throw new ProviderError('missingKey');
  const python = venvBin(dataDir, 'python');
  const out = join(tmpdir(), `voxmotion-vieneu-${randomUUID()}.wav`);
  try {
    await runProcess(python, ['-c', SYNTH_SCRIPT], {
      stdin: JSON.stringify({ text: input.text, voice: input.voice, out }),
      timeoutMs: 180_000,
    });
    if (!existsSync(out)) throw new ProviderError('response');
    const audio = readFileSync(out);
    if (!audio.length) throw new ProviderError('response');
    return {
      audio,
      format: 'wav',
      usage: { chars: [...input.text].length },
    };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError('response');
  } finally {
    rmSync(out, { force: true });
  }
}
