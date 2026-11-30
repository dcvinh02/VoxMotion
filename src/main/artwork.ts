import { SaxesParser } from 'saxes';
import { z } from 'zod';
import { ProviderError } from '../providers';

const palette = [
  '#30383e',
  '#59666d',
  '#89979d',
  '#b8c3c5',
  '#514239',
  '#88624f',
  '#b88870',
  '#dfbca6',
  '#394737',
  '#657259',
  '#97a18a',
  '#cecfb9',
  '#eee8dc',
  '#faf5e8',
  '#f5c518',
  '#d9922b',
  '#c2553a',
  '#9e3535',
  '#4f84b3',
  '#2c5278',
  '#9bc1db',
  '#497a74',
];
const shapes = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line']);
const attributes = new Set(
  'xmlns viewBox id transform d x y width height rx ry cx cy r x1 x2 y1 y2 points fill stroke stroke-width opacity fill-opacity stroke-opacity fill-rule stroke-linecap stroke-linejoin'.split(
    ' ',
  ),
);
const rgb = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
function paint(value: string) {
  if (value === 'none') return value;
  if (!/^#[\da-f]{6}$/i.test(value)) throw Error('Use six-digit hex paint');
  const v = rgb(value);
  const distance = (p: string) => rgb(p).reduce((sum, n, i) => sum + (n - v[i]!) ** 2, 0);
  return palette.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
}
export function cleanArtwork(input: string) {
  if (input.length > 100_000) throw Error('SVG too large');
  const xml = new SaxesParser({ xmlns: false });
  let output = '',
    depth = 0,
    parent: string | undefined;
  const stack: (string | undefined)[] = [];
  const parts = new Map<string, Set<string>>();
  const reject = () => {
    throw Error('Unsafe SVG');
  };
  xml.on('doctype', reject);
  xml.on('processinginstruction', reject);
  xml.on('cdata', reject);
  xml.on('text', (s) => {
    if (s.trim()) reject();
  });
  xml.on('opentag', (tag) => {
    if (
      ++depth > 32 ||
      (depth === 1 ? tag.name !== 'svg' : tag.name !== 'g' && !shapes.has(tag.name))
    )
      reject();
    stack.push(parent);
    if (tag.name === 'g' && tag.attributes.id) {
      parent = tag.attributes.id;
      if (!/^part-[a-z-]+-\d+$/.test(parent) || parts.has(parent))
        throw Error('Use unique part IDs');
      parts.set(parent, new Set());
    }
    if (shapes.has(tag.name) && (!parent || !tag.attributes.fill))
      throw Error('Every shape needs an explicit palette fill and a named part');
    output += '<' + tag.name;
    for (const [name, raw] of Object.entries(tag.attributes)) {
      if (!attributes.has(name) || /[<>&"'\\]|url\s*\(/i.test(raw)) reject();
      if (name === 'xmlns' && raw !== 'http://www.w3.org/2000/svg') reject();
      const value = name === 'fill' || name === 'stroke' ? paint(raw) : raw;
      if (parent && shapes.has(tag.name) && ['fill', 'stroke'].includes(name) && value !== 'none')
        parts.get(parent)?.add(value);
      output += ' ' + name + '="' + value + '"';
    }
    output += '>';
  });
  xml.on('closetag', (tag) => {
    output += '</' + tag.name + '>';
    depth--;
    parent = stack.pop();
  });
  xml.write(input.trim()).close();
  if (parts.size < 3 || [...parts.values()].some((set) => set.size < 3))
    throw Error('Need three detailed parts with three distinct tones each');
  return output;
}
export async function drawArtwork(
  description: string,
  note: string,
  examples: string[],
  draw: (prompt: string) => Promise<string>,
  render: (svg: string) => Promise<string>,
  grade?: (png: string) => Promise<{ score: number; feedback: string }>,
) {
  let feedback = '';
  for (let i = 0; i < 3; i++) {
    const prompt =
      'ARTWORK_V1\nReturn ONLY raw <svg ...>...</svg> markup (no markdown fences or explanation) for a richly detailed, layered editorial cut-paper illustration. Fill 40-75% of the viewBox with a clearly recognizable silhouette and fine visual details (curves, seams, textures, layered paper shadows and highlights — never crude isolated rectangles or bare triangles). Use at least three unique <g id="part-name-number"> groups, each containing multiple overlapping shapes and at least three distinct palette tones. Use explicit six-digit hex fills on every shape, no CSS, references or text. Approved examples and instructions follow.\n' +
      JSON.stringify({ description, note, palette, examples, feedback });
    const raw = await draw(prompt);
    const unwrapped = raw
      .trim()
      .replace(/^```(?:svg|xml)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    let svg: string;
    try {
      svg = cleanArtwork(unwrapped);
    } catch (e) {
      feedback = String(e);
      continue;
    }
    let png: string;
    try {
      png = await render(svg);
    } catch {
      feedback = 'SVG could not be rasterized. Use a valid viewBox and visible geometry.';
      continue;
    }
    if (!png) {
      feedback = 'Increase visible artwork coverage';
      continue;
    }
    const review = await grade?.(png);
    if (review && review.score < 82) {
      feedback = review.feedback;
      continue;
    }
    return { svg, png };
  }
  const error = new ProviderError('artworkQuality');
  error.message += ': ' + feedback;
  throw error;
}
export const gradeSchema = z.object({
  score: z.number().min(0).max(100),
  feedback: z.string().max(1000),
});
