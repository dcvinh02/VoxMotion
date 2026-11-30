/** Thumbnail background #f1dfbf in BGRA order (the grain overlay only shifts it by a few levels). */
const BACKGROUND = [0xbf, 0xdf, 0xf1] as const;

/**
 * True when fewer than 0.5% of the pixels differ visibly from the plain thumbnail background,
 * i.e. the capture happened before the picture was painted.
 */
export function onlyBackground(bgra: Uint8Array): boolean {
  let differing = 0;
  const pixels = bgra.length / 4;
  for (let i = 0; i < bgra.length; i += 4)
    if (
      Math.abs(bgra[i]! - BACKGROUND[0]) > 24 ||
      Math.abs(bgra[i + 1]! - BACKGROUND[1]) > 24 ||
      Math.abs(bgra[i + 2]! - BACKGROUND[2]) > 24
    )
      differing++;
  return differing < pixels * 0.005;
}
