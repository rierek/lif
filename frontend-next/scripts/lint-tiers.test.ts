import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
// @ts-expect-error plain .mjs without types
import { baselineReference, compare, raisedOver, scan } from './lint-tiers.mjs';

type Violation = { file: string; line: number; rule: string; message: string };

const story = (title: string) => `const meta = { title: '${title}' };\nexport default meta;\nexport const Default = {};\n`;

// A small app: each file breaks one rule on a known line, or is clean on purpose.
const fixture: Record<string, string> = {
  'README.md': '| FEK item | Path here | FEK commit |\n| --- | --- | --- |\n| `surface` | `src/components/ui/surface.tsx` | `abc` |\n',
  'src/design/register.mdx': '| ID | Name | File | Story title | Status |\n| `lif.atom.old-thing` | OldThing | `ui/old-thing.tsx` | `Atoms/OldThing` | retired |\n',
  // FEK copy: raw primitive, no story, still no finding.
  'src/components/ui/surface.tsx': 'export function Surface() {\n  return <button className="x" />;\n}\n',
  // Atom and Layout: raw markup is theirs.
  'src/components/ui/button.tsx': 'export function Button() {\n  return <button className="x" />;\n}\n',
  'src/components/ui/button.stories.tsx': story('Atoms/Button'),
  'src/components/ui/stack.tsx': 'export function Stack({ children }: { children?: unknown }) {\n  return <div className="grid">{children as never}</div>;\n}\n',
  'src/components/ui/stack.stories.tsx': story('Layouts/Stack'),
  // Molecule: a raw <button> (line 6), an import (line 3) and a lazy import (line 4) of an Organism; the type-only import passes.
  'src/components/item/item-row.tsx': [
    "import type { Props } from '../find/item-toolbar';",
    "import { Button } from '@/components/ui/button';",
    "import { ItemToolbar } from '../find/item-toolbar';",
    "const Lazy = lazy(() => import('@/components/find/item-toolbar'));",
    'export function ItemRow(_: Props) {',
    '  return <div><Button /><button /><ItemToolbar /><Lazy /></div>;',
    '}',
    ''
  ].join('\n'),
  'src/components/item/item-row.stories.tsx': story('Molecules/ItemRow'),
  // Organism: an inline part (line 3), a <div> with className (line 4).
  'src/components/find/item-toolbar.tsx': [
    "import { Button } from '@/components/ui/button';",
    'export type Props = { n: number };',
    'function Local() { return <Button />; }',
    'export function ItemToolbar() { return <div className="x"><Local /></div>; }',
    ''
  ].join('\n'),
  'src/components/find/item-toolbar.stories.tsx': story('Organisms/ItemToolbar'),
  // Organism that only composes: a map callback is no inline part.
  'src/components/find/clean.tsx': [
    "import { Button } from '@/components/ui/button';",
    "import { Stack } from '@/components/ui/stack';",
    'export function Clean({ ids }: { ids: string[] }) {',
    '  return <Stack>{ids.map((id) => <Button key={id} />)}</Stack>;',
    '}',
    ''
  ].join('\n'),
  'src/components/find/clean.stories.tsx': story('Organisms/Clean'),
  // Organism that hides markup: spread object literals (line 6), createElement (line 7), jsx (line 8).
  'src/components/find/sneaky.tsx': [
    "import { createElement } from 'react';",
    "import { jsx } from 'react/jsx-runtime';",
    "import { Button } from '@/components/ui/button';",
    'export function Sneaky() {',
    '  return (',
    "    <Button {...{ className: 'x' }} {...{ style: {} }}>",
    "      {createElement('div')}",
    "      {jsx('span', {})}",
    '    </Button>',
    '  );',
    '}',
    ''
  ].join('\n'),
  'src/components/find/sneaky.stories.tsx': story('Organisms/Sneaky'),
  // No ranked story (a Lab title does not rank) and an import of a retired file (line 1); a file of the same name
  // elsewhere (line 2) is not retired.
  'src/components/find/orphan.tsx': [
    "import { OldThing } from '@/components/ui/old-thing';",
    "import { OldThing as Other } from './old-thing';",
    'export const Orphan = () => <OldThing><Other /></OldThing>;',
    ''
  ].join('\n'),
  'src/components/find/orphan.stories.tsx': story('Lab/Orphan'),
  // Page: a <p> on line 3, and a style on line 4.
  'src/routes/items.tsx': [
    "import { Stack } from '@/components/ui/stack';",
    'export function Items() {',
    '  return <Stack><p>none</p>',
    '    <Stack style={{}} /></Stack>;',
    '}',
    ''
  ].join('\n'),
  'src/routes/items.stories.tsx': story('Pages/Items'),
  // The router mounts Items and Board as views; Helper is no route component, so no view.
  'src/router.tsx': [
    "import { createRootRoute } from '@tanstack/react-router';",
    "import { Items } from '@/routes/items';",
    "import { Board } from './routes/board';",
    'export const items = createRootRoute({ component: Items });',
    'export const board = createRootRoute({ component: Board });',
    ''
  ].join('\n'),
  // A view whose root is an Atom (line 3); a route helper the router does not mount is no view.
  'src/routes/board.tsx': "import { Button } from '@/components/ui/button';\nexport function Board() {\n  return <Button />;\n}\n",
  'src/routes/helper.tsx': "import { Button } from '@/components/ui/button';\nexport function Helper() {\n  return <Button />;\n}\n",
  // A helper of the design docs needs no story.
  'src/design/foundations/specimen.tsx': 'export const Specimen = () => <div />;\n',
  // A plain module without JSX needs no story.
  'src/lib/order.ts': 'export const order = 1;\n'
};

let found: Violation[];
const hits = (rule: string) => found.filter((v) => v.rule === rule).map((v) => `${v.file}:${v.line}`);

beforeAll(() => {
  const app = mkdtempSync(join(tmpdir(), 'lint-tiers-'));
  for (const [path, text] of Object.entries(fixture)) {
    mkdirSync(dirname(join(app, path)), { recursive: true });
    writeFileSync(join(app, path), text);
  }
  found = scan(app);
});

test('story-coverage: a component file without a ranked story fails; the design docs need none', () => {
  expect(hits('story-coverage')).toEqual(['src/components/find/orphan.tsx:1']);
});

test('tier-boundary: a Molecule importing an Organism fails, also through import(); type-only passes', () => {
  expect(hits('tier-boundary')).toEqual(['src/components/item/item-row.tsx:3', 'src/components/item/item-row.tsx:4']);
});

test('no-raw-primitive: a <button> outside Atoms and Layouts fails; FEK copies take no part', () => {
  expect(hits('no-raw-primitive')).toEqual(['src/components/item/item-row.tsx:6']);
});

test('compose-only: an Organism or Page with an element, className, style or inline part fails', () => {
  expect(hits('compose-only')).toEqual([
    'src/components/find/item-toolbar.tsx:3',
    'src/components/find/item-toolbar.tsx:4',
    'src/components/find/item-toolbar.tsx:4',
    'src/components/find/sneaky.tsx:6',
    'src/components/find/sneaky.tsx:6',
    'src/components/find/sneaky.tsx:7',
    'src/components/find/sneaky.tsx:8',
    'src/routes/items.tsx:3',
    'src/routes/items.tsx:4'
  ]);
  expect(found.find((v) => v.message.startsWith('inline part'))?.message).toContain('Local');
});

test('page-root: a view returns a Layout at its root; a route file the router does not mount is no view', () => {
  expect(hits('page-root')).toEqual(['src/routes/board.tsx:3']);
});

test('retired-name: an import of the path the register marks retired fails, a same-named file elsewhere passes', () => {
  expect(hits('retired-name')).toEqual(['src/components/find/orphan.tsx:1']);
});

test('the baseline lets frozen violations pass and fails on a new one', () => {
  const v = (rule: string) => ({ file: 'a.tsx', line: 1, rule, message: 'x.' });
  expect(compare([v('compose-only')], { 'a.tsx': { 'compose-only': 1 } })).toEqual([]);
  expect(compare([v('compose-only'), v('compose-only')], { 'a.tsx': { 'compose-only': 1 } }).join('\n')).toContain('the baseline allows 1');
  expect(compare([v('tier-boundary')], {})).toEqual(['a.tsx:1: tier-boundary: x.']);
});

test('a baseline raised by hand over its reference fails', () => {
  const base = { 'a.tsx': { 'compose-only': 2 } };
  expect(raisedOver({ 'a.tsx': { 'compose-only': 2 } }, base)).toEqual([]);
  expect(raisedOver({ 'a.tsx': { 'compose-only': 1 } }, base)).toEqual([]);
  expect(raisedOver({ 'a.tsx': { 'compose-only': 3 } }, base)).toHaveLength(1);
  expect(raisedOver({ 'b.tsx': { 'tier-boundary': 1 } }, base)).toHaveLength(1);
});

test('a hand raise is caught against the baseline at the merge base, else against the first commit that added it', () => {
  const repo = mkdtempSync(join(tmpdir(), 'lint-tiers-git-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, stdio: 'ignore' });
  const path = 'frontend-next/scripts/lint-tiers-baseline.json';
  const commit = (file: string, counts: object, message: string) => {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), JSON.stringify(counts));
    git('add', '.');
    git('commit', '-q', '-m', message);
  };
  expect(baselineReference(path, repo)).toBeNull(); // no git repository: skipped
  git('init', '-q', '-b', 'release/web-ui');
  commit(path, { 'a.tsx': { 'compose-only': 2 } }, 'base');
  git('switch', '-q', '-c', 'feat/x');
  // On the merge base: the reference is the line's file.
  commit(path, { 'a.tsx': { 'compose-only': 5 } }, 'raise');
  expect(baselineReference(path, repo)).toEqual({ 'a.tsx': { 'compose-only': 2 } });
  expect(raisedOver({ 'a.tsx': { 'compose-only': 5 } }, baselineReference(path, repo))).toHaveLength(1);
  // Absent at the merge base: the reference is the file as the first branch commit that added it wrote it.
  const fresh = 'frontend-next/src/design-baseline.json';
  commit(fresh, { 'b.tsx': { mdx: 1 } }, 'add');
  commit(fresh, { 'b.tsx': { mdx: 1 }, 'c.tsx': { mdx: 1 } }, 'raise by a new key');
  const reference = baselineReference(fresh, repo);
  expect(reference).toEqual({ 'b.tsx': { mdx: 1 } });
  expect(raisedOver({ 'b.tsx': { mdx: 1 }, 'c.tsx': { mdx: 1 } }, reference)).toHaveLength(1);
  // A delete and a re-add with raised counts keeps the first add as the reference.
  git('rm', '-q', fresh);
  git('commit', '-q', '-m', 'delete');
  commit(fresh, { 'b.tsx': { mdx: 3 } }, 're-add raised');
  expect(baselineReference(fresh, repo)).toEqual({ 'b.tsx': { mdx: 1 } });
  expect(raisedOver({ 'b.tsx': { mdx: 3 } }, baselineReference(fresh, repo))).toHaveLength(1);
  expect(baselineReference('frontend-next/missing.json', repo)).toBeNull(); // never committed: skipped
});

test('the baseline only shrinks: a count below it fails until it is lowered', () => {
  expect(compare([], { 'a.tsx': { 'compose-only': 2 } })).toEqual([
    'a.tsx: compose-only: 0 left, the baseline says 2. Lower it: node scripts/lint-tiers.mjs --write-baseline'
  ]);
});
