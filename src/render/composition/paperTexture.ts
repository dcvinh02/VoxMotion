import type { PaperMaterial } from '../../core/paper';

export function paperSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export function paperRandom(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const textures = new Map<string, string>();
export const TILE_SIZE = 96;

export function paperTexture(material: PaperMaterial, seed: number): string {
  const { fibre, grain, relief, marks } = material;
  const key = JSON.stringify([fibre, grain, relief, marks, seed]);
  const cached = textures.get(key);
  if (cached) return cached;

  const random = paperRandom(seed);
  const coord = () => Math.floor(random() * TILE_SIZE);
  const ink = '#382514';
  const fibres = Array.from({ length: 140 }, () => {
    const x = coord();
    const y = coord();
    return `M${x} ${y}l${1 + Math.floor(random() * 7)} ${(coord() % 3) - 1}`;
  }).join('');
  const grains = Array.from({ length: 700 }, () => `M${coord()} ${coord()}h1`).join('');
  const details = {
    fibres: Array.from({ length: 16 }, (_, i) => `M0 ${i * 6}h96`).join(''),
    print: Array.from(
      { length: 36 },
      (_, i) => `M${(i % 2) * 48 + 4} ${4 + Math.floor(i / 2) * 5}h${12 + (coord() % 28)}`,
    ).join(''),
    creases:
      'M0 22l26 9 28-20 42 11M12 0l14 31-8 46 12 19M54 11l17 48-7 21 14 16M0 72l18 5 53-18 25 13',
    flecks: Array.from({ length: 100 }, () => `M${coord()} ${coord()}l2 1`).join(''),
    stains: 'M13 26q13-18 23 0t-15 9zM51 64q9-23 27-11t-5 23zM7 67l3 2M82 15l5 2',
  }[marks];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><g fill="none" stroke="${ink}"><path d="${fibres}" opacity="${fibre}"/><path d="${grains}" opacity="${grain}"/><path d="${details}" stroke-width="${marks === 'creases' ? 3 : 1.5}" opacity="${relief}"/></g></svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  if (textures.size >= 64) textures.delete(textures.keys().next().value!);
  textures.set(key, url);
  return url;
}

export function tornEdge(seed: number, strength: number): string {
  const random = paperRandom(seed);
  const inset = () => (random() * strength).toFixed(2);
  const points = Array.from({ length: 17 }, (_, i) => i * 6.25);
  return `polygon(${[
    ...points.map((x) => `${x}% ${inset()}%`),
    ...points.map((y) => `${100 - Number(inset())}% ${y}%`),
    ...points.map((_, i) => `${100 - i * 6.25}% ${100 - Number(inset())}%`),
    ...points.map((_, i) => `${inset()}% ${100 - i * 6.25}%`),
  ].join(',')})`;
}
