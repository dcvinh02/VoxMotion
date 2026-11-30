import {
  closeSync,
  mkdtempSync,
  openSync,
  readSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, sep } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { nativeImage } from 'electron';
import { SaxesParser } from 'saxes';
import type { Project } from '@core/project/schema';
import type { QaAsset, QaAudio } from './projectQa';
import { inspectFont } from './typographyLibrary';
import { prepareAudioMix } from '../render/masterAudio';
import { MIX_RATE } from '../audio/mix';
import { readWavInfo } from '../audio/wav';
import { captureThumbnail } from '../library/thumbnails';

export async function qaMedia(
  project: Project,
  dir: string,
  review: (id: number, asset: Project['assets'][number]) => string | undefined,
  binariesDirectory: string | null,
) {
  const root = realpathSync(dir);
  const decoded = new Set<string>();
  const referenced = new Set(
    project.timeline.tracks
      .filter((track) => !track.muted)
      .flatMap((track) =>
        track.clips.filter((clip) => !clip.hidden).map(({ assetRef }) => assetRef),
      ),
  );
  for (const asset of project.assets) {
    if (
      !referenced.has(asset.id) ||
      asset.type !== 'image' ||
      !['.webp', '.gif'].includes(extname(asset.file).toLowerCase())
    )
      continue;
    try {
      const path = realpathSync(join(root, asset.file));
      if (!path.startsWith(root + sep) || statSync(path).size > 32_000_000) continue;
      if (nativeImage.createFromPath(path).isEmpty())
        await captureThumbnail(path, 'image', root, binariesDirectory);
      decoded.add(asset.id);
    } catch {
      // The common asset check below reports missing or undecodable files.
    }
  }
  function inspect(asset: Project['assets'][number]): QaAsset {
    const result: QaAsset = {};
    try {
      const path = realpathSync(join(root, asset.file));
      const size = statSync(path, { throwIfNoEntry: false });
      if (!path.startsWith(root + sep) || !size?.isFile() || !size.size)
        return { problem: 'missingAsset' };
      if (
        asset.type === 'image' &&
        !decoded.has(asset.id) &&
        nativeImage.createFromPath(path).isEmpty()
      )
        result.problem = 'brokenImage';
      if (asset.type === 'svg') {
        if (size.size > 8_000_000) return { problem: 'brokenImage' };
        const parser = new SaxesParser({ xmlns: true });
        let canvas = false;
        let rootSeen = false;
        parser.on('opentag', (tag) => {
          if (!rootSeen) canvas = tag.local === 'svg';
          rootSeen = true;
        });
        parser.write(readFileSync(path, 'utf8')).close();
        if (!canvas) result.problem = 'brokenImage';
      }
      if (asset.type === 'font') result.missingGlyphs = inspectFont(path).font.missing;
    } catch (error) {
      result.problem =
        (error as NodeJS.ErrnoException).code === 'ENOENT'
          ? 'missingAsset'
          : ['image', 'svg'].includes(asset.type)
            ? 'brokenImage'
            : 'missingAsset';
    }
    const libraryId = asset.libraryAssetId ?? Number(/^library-(\d+)$/.exec(asset.id)?.[1]);
    if (libraryId > 0) result.review = review(libraryId, asset);
    return result;
  }
  const audio: QaAudio = {};
  if (
    project.timeline.tracks.some(
      (track) =>
        !track.muted &&
        ['voice', 'music', 'ambience', 'sfx'].includes(track.kind) &&
        track.clips.some((clip) => !clip.hidden && clip.assetRef),
    )
  ) {
    const work = mkdtempSync(join(tmpdir(), 'vox-qa-'));
    try {
      const { mix, measured, inputs } = await prepareAudioMix(
        { project, projectDir: root, binariesDirectory },
        work,
        undefined,
      );
      const { fps } = project.timeline;
      const lufs = Number(measured.input_i);
      const peak = Number(measured.input_tp);
      if (Math.abs(lufs - project.settings.loudness) > 5 || peak > -0.5)
        audio.loudness = `${Number.isFinite(lufs) ? lufs : '−∞'} LUFS · ${Number.isFinite(peak) ? peak : '−∞'} dBTP`;
      const fd = openSync(mix, 'r');
      try {
        const samples = Buffer.alloc((MIX_RATE * 2 * 4) / 4);
        let index = 0;
        let silenceStart = 0;
        let silenceLength = 0;
        audio.silence = [];
        for (let size = readSync(fd, samples); size > 0; size = readSync(fd, samples)) {
          let max = 0;
          for (let offset = 0; offset + 4 <= size; offset += 148)
            max = Math.max(max, Math.abs(samples.readFloatLE(offset)));
          if (max < 0.001) {
            if (!silenceLength) silenceStart = index;
            if (++silenceLength === 8) audio.silence.push(Math.round((silenceStart * fps) / 4));
          } else silenceLength = 0;
          if (++index % 20 === 0) await setImmediate();
        }
      } finally {
        closeSync(fd);
      }
      const music = project.timeline.tracks
        .filter((track) => track.kind === 'music' && !track.muted)
        .flatMap((track) => track.clips.filter((clip) => !clip.hidden && !clip.props.muted));
      audio.musicCuts = music.flatMap((clip) => {
        const input = inputs.find(
          ({ clip: sound }) =>
            sound.kind === 'music' &&
            sound.asset.id === clip.assetRef &&
            sound.at === clip.start / fps,
        );
        if (!input) return [];
        const wav = readFileSync(input.file);
        const info = readWavInfo(wav);
        const early = !input.clip.loop && info.durationSec < input.clip.length - 0.12;
        const frame = early
          ? clip.start + Math.round(info.durationSec * fps)
          : clip.start + clip.duration;
        // A quiet tail or a nearby crossfade avoids an abrupt ending.
        if (
          (!early && input.clip.fadeOut >= 0.075) ||
          music.some(
            (other) =>
              other.id !== clip.id && other.start <= frame && other.start + other.duration > frame,
          )
        )
          return [];
        const tailBytes = Math.floor(MIX_RATE * 0.045) * 4;
        let peak = 0;
        for (let i = Math.max(44, wav.length - tailBytes); i + 2 <= wav.length; i += 2)
          peak = Math.max(peak, Math.abs(wav.readInt16LE(i)) / 32768);
        return peak * input.clip.gain > 0.045 ? [{ clipId: clip.id, frame: frame - 1, early }] : [];
      });
    } catch {
      // A failed decode is handled separately by checking each referenced audible asset.
      const { audioPreview } = await import('../audio/decode');
      audio.unreadable = [];
      for (const asset of project.assets.filter(
        (candidate) =>
          candidate.type === 'audio' &&
          project.timeline.tracks.some(
            (track) =>
              !track.muted &&
              track.clips.some((clip) => !clip.hidden && clip.assetRef === candidate.id),
          ),
      )) {
        try {
          const path = realpathSync(join(root, asset.file));
          if (!path.startsWith(root + sep)) throw new Error('Invalid project audio path');
          await audioPreview(path, binariesDirectory, 0.5);
        } catch {
          audio.unreadable.push(asset.id);
        }
      }
      if (!audio.unreadable.length) throw new Error('QA could not analyze the audio mix');
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }
  return { inspect, audio };
}
