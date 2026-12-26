import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
// @ts-expect-error plain .mjs without types
import { composition, diagram, drift, END, START } from './gen-composition.mjs';

const story = (title: string) => `const meta = { title: '${title}' };\nexport default meta;\nexport const Default = {};\n`;
const page = '# X\n\n## Purpose\n\nText.\n\n## Preview\n\nText.\n\n## Decisions & Information\n\nNone recorded.\n';

// A small app: Chip uses Button with literal props; the items page uses Chip; a FEK copy and a story stay out.
const fixture: Record<string, string> = {
  'README.md': '| FEK item | Path here | FEK commit |\n| --- | --- | --- |\n| `surface` | `src/components/ui/surface.tsx` | `abc` |\n',
  'src/components/ui/surface.tsx': "import { Button } from './button';\nexport function Surface() { return <Button appearance=\"link\" />; }\n",
  'src/components/ui/button.tsx': 'export function Button(_: object) { return null; }\n',
  'src/components/ui/button.stories.tsx': story('Atoms/Button'),
  'src/components/ui/button.mdx': page,
  'src/components/ui/chip.tsx': [
    "import { Button } from './button';",
    'export function Chip({ n }: { n: string }) {',
    '  return <Button appearance="outline" size="small" disabled className="x" data-testid="t" label={n} key="k" />;',
    '}',
    ''
  ].join('\n'),
  'src/components/ui/chip.stories.tsx': story('Molecules/Chip'),
  'src/components/ui/chip.mdx': page,
  'src/routes/items.tsx': "import { lazy } from 'react';\nconst Chip = lazy(() => import('@/components/ui/chip'));\nexport function Items() { return <Chip />; }\n",
  'src/routes/items.stories.tsx': story('Pages/Items')
};

const app = mkdtempSync(join(tmpdir(), 'gen-composition-'));
for (const [path, text] of Object.entries(fixture)) {
  mkdirSync(dirname(join(app, path)), { recursive: true });
  writeFileSync(join(app, path), text);
}
const file = (path: string) => join(app, path);

test('a diagram shows the parts used on the left, the users on the right, edges with at most three literal props', () => {
  const parts = composition(app);
  expect(diagram(parts, file('src/components/ui/chip.tsx'))).toBe(
    [
      'flowchart LR',
      '  Chip["Chip (Molecule)"]:::self',
      '  Button["Button (Atom)"]',
      '  Button -->|"appearance=outline, size=small, disabled=true"| Chip',
      '  Items["Items (Page)"]',
      '  Chip --> Items',
      '  classDef self stroke-width:3px'
    ].join('\n')
  );
  // The FEK copy that uses Button is no node.
  expect(diagram(parts, file('src/components/ui/button.tsx'))).not.toContain('Surface');
});

test('the generated block lands after Preview, writing is idempotent, and a planted drift fails the check', () => {
  const pending = drift(app);
  expect(pending.map((d: { mdx: string }) => d.mdx).sort()).toEqual([file('src/components/ui/button.mdx'), file('src/components/ui/chip.mdx')]);
  for (const { mdx, next } of pending) writeFileSync(mdx, next);
  expect(drift(app)).toEqual([]);
  const chip = readFileSync(file('src/components/ui/chip.mdx'), 'utf8');
  expect(chip.indexOf('## Composition')).toBeGreaterThan(chip.indexOf('## Preview'));
  expect(chip.indexOf('## Composition')).toBeLessThan(chip.indexOf('## Decisions & Information'));
  writeFileSync(file('src/components/ui/chip.mdx'), chip.replace('Chip --> Items', 'Chip --> Board'));
  expect(drift(app).map((d: { mdx: string }) => d.mdx)).toEqual([file('src/components/ui/chip.mdx')]);
  expect(chip.slice(chip.indexOf(START), chip.indexOf(END))).toContain('```mermaid');
});
