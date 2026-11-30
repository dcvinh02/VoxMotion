import { it, expect, vi } from 'vitest';
import { cleanArtwork, drawArtwork } from './artwork';
import { mockAdapters } from './dev/providerMock';
it('rejects active content and flat artwork', () => {
  for (const svg of [
    '<svg><script/></svg>',
    '<svg><path onclick="alert(1)"/></svg>',
    '<svg><rect fill="#30383e"/></svg>',
  ])
    expect(() => cleanArtwork(svg)).toThrow();
});
it('passes notes and feedback and stops after two redraws', async () => {
  const draw = vi.fn(
    async (prompt: string) =>
      (await mockAdapters.llm.generate({ model: 'demo', prompt, maxTokens: 6000 })).text,
  );
  const grade = vi.fn(async () => ({ score: 40, feedback: 'Improve shading' }));
  await expect(
    drawArtwork('house', 'red roof', [], draw, async () => 'png', grade),
  ).rejects.toThrow('Improve shading');
  expect(draw).toHaveBeenCalledTimes(3);
  expect(draw.mock.calls[0]?.[0]).toContain('red roof');
  expect(draw.mock.calls[1]?.[0]).toContain('Improve shading');
  expect(grade).toHaveBeenCalledTimes(3);
});
it('unwraps markdown SVG fences returned by language models', async () => {
  const sample = (
    await mockAdapters.llm.generate({ model: 'demo', prompt: 'ARTWORK_V1', maxTokens: 6000 })
  ).text;
  const result = await drawArtwork(
    'lighthouse',
    '',
    [],
    async () => '```svg\n' + sample + '\n```',
    async () => 'png',
    async () => ({ score: 85, feedback: 'Good' }),
  );
  expect(result.svg.startsWith('<svg')).toBe(true);
});
it('keeps editorial accent colors and enforces the 82 vision grade threshold', async () => {
  const sample =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><g id="part-a-1"><path fill="#f5c518" d="M0 0h50v50z"/><path fill="#4f84b3" d="M10 10h50v50z"/><path fill="#c2553a" d="M20 20h50v50z"/></g><g id="part-b-2"><path fill="#30383e" d="M0 0h50v50z"/><path fill="#59666d" d="M10 10h50v50z"/><path fill="#faf5e8" d="M20 20h50v50z"/></g><g id="part-c-3"><path fill="#394737" d="M0 0h50v50z"/><path fill="#497a74" d="M10 10h50v50z"/><path fill="#9bc1db" d="M20 20h50v50z"/></g></svg>';
  const cleaned = cleanArtwork(sample);
  expect(cleaned).toContain('#f5c518');
  expect(cleaned).toContain('#4f84b3');
  const grade = vi.fn(async () => ({ score: 78, feedback: 'Needs clearer silhouette' }));
  await expect(
    drawArtwork(
      'prism',
      '',
      [],
      async () => sample,
      async () => 'png',
      grade,
    ),
  ).rejects.toThrow('Needs clearer silhouette');
  expect(grade).toHaveBeenCalledTimes(3);
});
