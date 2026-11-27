export const SCENE_FONT = '"Be Vietnam Pro", sans-serif';
export const SCENE_LEADING = 1.34;

type Measure = (text: string, size: number) => number;
const graphemes = new Intl.Segmenter('vi', { granularity: 'grapheme' });
let context: CanvasRenderingContext2D | null | undefined;

export function measureSceneText(
  text: string,
  size: number,
  weight: 600 | 800,
  family = SCENE_FONT,
): number {
  if (context === undefined && typeof CanvasRenderingContext2D !== 'undefined') {
    context = document.createElement('canvas').getContext('2d');
  }
  if (!context) return Array.from(text).length * size * 0.61;
  context.font = `${weight} ${size}px ${family}`;
  return context.measureText(text).width;
}

/** Wrap at Vietnamese spaces first. Only split an overlong token, always by grapheme. */
function wrap(
  copy: string,
  width: number,
  measure: (text: string) => number,
  limit: number,
  splitTokens: boolean,
) {
  const lines: string[] = [];
  for (const paragraph of copy.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/ +/u).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (lines.length >= limit) return { lines, overflow: true };
      line = '';
      if (measure(word) <= width) {
        line = word;
      } else {
        if (!splitTokens) return { lines, overflow: true };
        for (const { segment } of graphemes.segment(word)) {
          if (measure(segment) > width) return { lines, overflow: true };
          if (line && measure(line + segment) > width) {
            lines.push(line);
            if (lines.length >= limit) return { lines, overflow: true };
            line = '';
          }
          line += segment;
        }
      }
    }
    if (lines.length >= limit) return { lines, overflow: true };
    lines.push(line);
  }
  return { lines, overflow: lines.some((line) => measure(line) > width) };
}

export function fitSceneText(
  input: string,
  width: number,
  height: number,
  maxSize: number,
  measure: Measure,
) {
  const copy = input
    .normalize('NFC')
    .replace(/\r\n?/gu, '\n')
    .replace(/[\t\f ]+/gu, ' ')
    .replace(/ +([,.;:!?…%)\]»”])/gu, '$1')
    .replace(/([([«“]) +/gu, '$1')
    .replace(/(?<=\d) (?=\d{3}(?:\D|$))/gu, '\u00a0')
    .trim();
  const available = width * 0.97;
  const maximum = Math.max(1, Math.floor(Math.min(maxSize, height / SCENE_LEADING)));
  const minimum = Math.min(12, maximum);
  const fit = (fontSize: number, splitTokens: boolean) =>
    wrap(
      copy,
      available,
      (line) => measure(line, fontSize),
      Math.floor(height / (fontSize * SCENE_LEADING)),
      splitTokens,
    );
  const splitTokens = fit(minimum, false).overflow;
  let low = minimum;
  let high = maximum;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fit(middle, splitTokens).overflow) high = middle - 1;
    else low = middle;
  }
  const { lines, overflow } = fit(low, splitTokens);
  if (overflow) {
    const last = Array.from(graphemes.segment(lines.at(-1) ?? ''), ({ segment }) => segment);
    while (last.length && measure(last.join('').trimEnd() + '…', low) > available) last.pop();
    const end = last.join('').trimEnd() + '…';
    lines[Math.max(0, lines.length - 1)] = measure(end, low) <= available ? end : '';
  }
  return { lines, fontSize: low, overflow };
}
