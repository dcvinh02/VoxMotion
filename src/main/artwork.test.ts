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
