import { mapSpeechRange, type NormalizedSpeech } from './normalize';
import { subtitleFrame, type SubtitleWord } from '../project/subtitles';

export type WordTime = { text: string; startMs: number; endMs: number };
const key = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const tokens = (text: string) =>
  [...text.matchAll(/\S+/gu)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
    key: key(m[0]),
  }));

/** Match ordered transcript words to the script, then group expanded tokens by the original word. */
export function originalWordTimes(
  speech: NormalizedSpeech,
  observed: WordTime[],
  durationMs: number,
): SubtitleWord[] {
  const original = tokens(speech.original);
  const spoken = tokens(speech.spoken)
    .filter((w) => w.key)
    .slice(0, 4000);
  const recognized = observed
    .filter(
      (w) =>
        key(w.text) &&
        Number.isFinite(w.startMs) &&
        Number.isFinite(w.endMs) &&
        w.endMs > w.startMs &&
        w.startMs >= 0 &&
        w.startMs < durationMs,
    )
    .slice(0, 4000)
    .map((w) => ({ ...w, key: key(w.text) }));
  const width = recognized.length + 1;
  const lengths = new Uint16Array((spoken.length + 1) * width);
  for (let i = spoken.length - 1; i >= 0; i--)
    for (let j = recognized.length - 1; j >= 0; j--) {
      const offset = i * width + j;
      lengths[offset] =
        spoken[i]!.key === recognized[j]!.key
          ? lengths[offset + width + 1]! + 1
          : Math.max(lengths[offset + width]!, lengths[offset + 1]!);
    }
  const ranges = new Map<string, { start: number; end: number; startMs: number; endMs: number }>();
  for (let i = 0, j = 0; i < spoken.length && j < recognized.length;) {
    const token = spoken[i]!,
      word = recognized[j]!;
    if (token.key !== word.key) {
      if (lengths[(i + 1) * width + j]! > lengths[i * width + j + 1]!) i++;
      else j++;
      continue;
    }
    i++;
    j++;
    const mapped = mapSpeechRange(speech.spans, token.start, token.end, 'spoken');
    if (!mapped) continue;
    const range = original.filter((w) => w.start < mapped.end && w.end > mapped.start);
    if (!range.length) continue;
    const start = range[0]!.start;
    const end = range.at(-1)!.end;
    const id = start + ':' + end;
    const existing = ranges.get(id);
    ranges.set(id, {
      start,
      end,
      startMs: existing?.startMs ?? word.startMs,
      endMs: Math.min(Math.max(existing?.endMs ?? 0, word.endMs), durationMs),
    });
  }
  const result = new Map<number, SubtitleWord>();
  for (const range of ranges.values()) {
    const words = original.filter((word) => word.start >= range.start && word.end <= range.end);
    const span = range.endMs - range.startMs;
    for (const [i, word] of words.entries()) {
      const existing = result.get(word.start);
      result.set(word.start, {
        text: word.text,
        startMs: Math.min(
          existing?.startMs ?? Infinity,
          Math.round(range.startMs + (span * i) / words.length),
        ),
        endMs: Math.max(
          existing?.endMs ?? 0,
          Math.round(range.startMs + (span * (i + 1)) / words.length),
        ),
      });
    }
  }
  let end = 0;
  return [...result.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([, word]) => {
      const startMs = Math.max(end, word.startMs);
      if (word.endMs <= startMs || word.text.length > 150) return [];
      end = word.endMs;
      return [{ ...word, startMs }];
    });
}

export function cueFrame(words: SubtitleWord[], keyword: string, fps: number) {
  const phrase = tokens(keyword)
    .map((word) => word.key)
    .filter(Boolean);
  if (!phrase.length) return undefined;
  const index = words.findIndex((_word, i) =>
    phrase.every((part, j) => key(words[i + j]?.text ?? '') === part),
  );
  return index < 0 ? undefined : subtitleFrame(words[index]!.startMs, fps);
}
