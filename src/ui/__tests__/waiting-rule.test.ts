import { resolve } from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../../..');
const eslint = new ESLint({ cwd: ROOT });

async function messagesFor(code: string, file = 'src/ui/app/Sample.tsx') {
  const [result] = await eslint.lintText(code, { filePath: resolve(ROOT, file) });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-syntax');
}

describe('lint reminder: use the shared waiting system', () => {
  it('flags home-made loading state', async () => {
    const found = await messagesFor(
      "import { useState } from 'react';\nexport function A() {\n  const [loading, setLoading] = useState(false);\n  return null;\n}\n",
    );
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]?.message).toContain('useRunTask');
  });

  it('flags loading props on components', async () => {
    const found = await messagesFor('export const B = () => <Button loading>Go</Button>;\n');
    expect(found).toHaveLength(1);
  });

  it('allows the browser’s lazy image loading and normal code', async () => {
    expect(
      await messagesFor('export const C = () => <img loading="lazy" alt="" />;\n'),
    ).toHaveLength(0);
    expect(
      await messagesFor(
        "import { useState } from 'react';\nexport function D() {\n  const [open, setOpen] = useState(false);\n  return null;\n}\n",
      ),
    ).toHaveLength(0);
  });
}, 30_000);
