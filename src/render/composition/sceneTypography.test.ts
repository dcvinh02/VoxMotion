import { expect, it } from 'vitest';
import { fitSceneText } from './sceneTypography';

const measure = (line: string, size: number) => [...line].length * size * 0.6;
it('normalizes Vietnamese accents, keeps closing punctuation attached and wraps at spaces', () => {
  const result = fitSceneText('Tiếng Việt , xuống dòng đúng.', 130, 100, 19, measure);
  expect(result.overflow).toBe(false);
  expect(result.lines.join(' ')).toBe('Tiếng Việt, xuống dòng đúng.');
  expect(result.lines.every((line) => !line.startsWith(','))).toBe(true);
});

it('keeps graphemes intact and bounds extreme copy with an ellipsis', () => {
  const result = fitSceneText('👩🏽‍💻'.repeat(500), 105, 42, 32, measure);
  expect(result.overflow).toBe(true);
  expect(result.lines.length).toBeLessThanOrEqual(2);
  expect(result.lines.at(-1)).toMatch(/^(👩🏽‍💻)*…$/u);
  expect(result.lines.every((line) => measure(line, result.fontSize) <= 105)).toBe(true);
});

it('shrinks a long formatted number before splitting its digits', () => {
  const digits = '987.654.321.098.765.432';
  const result = fitSceneText(digits, 185, 180, 80, measure);
  expect(result.lines).toEqual([digits]);
  expect(result.overflow).toBe(false);
});
