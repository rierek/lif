import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, test } from 'vitest';
// @ts-expect-error plain .mjs without types
import { colourLines, cssNameLines, designFiles, hardCodedNameLines, propertyDeclarationLines, rootAbsoluteLines } from './lint-paths.mjs';

test('flags a root-absolute /api or /assets string in every quote style', () => {
  for (const code of ["fetch('/api/graphql')", 'fetch("/api/graphql")', 'img(`/assets/${name}.png`)']) {
    expect(rootAbsoluteLines(code), code).toHaveLength(1);
  }
});

test('lets relative paths, router links and prose through', () => {
  for (const code of ["apiUrl('api/graphql')", "'./assets/a.js'", 'to="/items"', "// the /api prefix"]) {
    expect(rootAbsoluteLines(code), code).toEqual([]);
  }
});

test('flags a built-in status, type or priority name as a whole string literal', () => {
  const names = ['todo', 'in-progress', 'completed', 'scrapped', 'draft', 'milestone', 'epic', 'feature', 'bug', 'task'];
  for (const name of [...names, 'critical', 'high', 'normal', 'low', 'deferred']) {
    for (const code of [`x === '${name}'`, `x === "${name}"`, `switch (s) { case \`${name}\`: }`]) {
      expect(hardCodedNameLines(code), code).toHaveLength(1);
    }
  }
});

test('lets words inside longer strings, identifiers and comments through', () => {
  for (const code of ["'Create a task'", 'taskList', "'todo-list'", "'/items/$id'", '// todo: later', 'type: ChangeType.Deleted']) {
    expect(hardCodedNameLines(code), code).toEqual([]);
  }
});

test('flags a CSS attribute selector on a built-in name', () => {
  for (const code of ['[data-status=todo] { color: red }', '[data-priority="high"] {}', "a[data-type='epic'], b {}", '[data-status = in-progress]{}']) {
    expect(cssNameLines(code), code).toHaveLength(1);
  }
});

test('lets other CSS through', () => {
  for (const code of ['[data-known=true] {}', '[data-state=live] {}', '.todo-list { color: red }', '--ctp-green: #40a02b;']) {
    expect(cssNameLines(code), code).toEqual([]);
  }
});

test('flags a colour literal and a Tailwind palette class', () => {
  const code = ['color: #fff;', 'a { b: #1b2635cc }', 'c: rgb(0 0 0 / 5%)', 'c: rgba(0,0,0,.5)', 'c: hsl(10 20% 30%)', 'c: oklch(0.5 0 0)', 'className="bg-red-500"', 'className="hover:text-slate-900/50"'];
  for (const line of code) expect(colourLines(line), line).toHaveLength(1);
});

test('flags white, black and the Tailwind 4.3 palettes', () => {
  const code = ['className="bg-white"', 'className="text-black/50"', 'className="ring-offset-white"', 'className="bg-mauve-500"', 'className="text-olive-100"', 'className="border-mist-200"', 'className="fill-taupe-950"'];
  for (const line of code) expect(colourLines(line), line).toHaveLength(1);
});

test('lets tokens, words and anchors through the colour check', () => {
  const code = ['className="bg-popover text-text-muted"', "color: var(--brand)", 'href="#items"', 'to="/items#top"', "'tired-100'", 'label(x)', 'const sky = 1', 'w-100', 'className="bg-whitespace text-blacksmith"', 'className="font-black"', "'mist-weather'"];
  for (const line of code) expect(colourLines(line), line).toEqual([]);
});

test('flags a custom property declaration', () => {
  for (const code of ['  --x: #fff;', ':root { --x: 1px }', 'a { b: c; --x:1 }', '--radius:0.5rem']) {
    expect(propertyDeclarationLines(code), code).toHaveLength(1);
  }
});

test('lets a runtime variable, a use and a Tailwind arbitrary property through', () => {
  const code = ["style={{ '--dock-h': room }}", "{ '--rows': `${n}fr` }", 'className="h-(--dock-h) [--drawer-px:1rem]"', 'color: var(--brand);'];
  for (const line of code) expect(propertyDeclarationLines(line), line).toEqual([]);
});

test('scans the design documents and the Storybook CSS outside src/', () => {
  const root = mkdtempSync(join(tmpdir(), 'lint-paths-'));
  const app = join(root, 'frontend-next');
  mkdirSync(join(app, '.storybook'), { recursive: true });
  for (const file of ['DESIGN.md', 'PRODUCT.md', 'frontend-next/.storybook/docs.css', 'frontend-next/.storybook/main.ts']) writeFileSync(join(root, file), '');
  expect(designFiles(app).map((f: string) => basename(f)).sort()).toEqual(['DESIGN.md', 'PRODUCT.md', 'docs.css']);
});

test('skips a PRODUCT.md that does not exist', () => {
  const root = mkdtempSync(join(tmpdir(), 'lint-paths-'));
  mkdirSync(join(root, 'frontend-next'));
  writeFileSync(join(root, 'DESIGN.md'), '');
  expect(designFiles(join(root, 'frontend-next')).map((f: string) => basename(f))).toEqual(['DESIGN.md']);
});

test('reports the 1-based line number', () => {
  expect(colourLines('a\nb: #fff').map((hit: { line: number }) => hit.line)).toEqual([2]);
});
