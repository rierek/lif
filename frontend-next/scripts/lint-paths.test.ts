import { expect, test } from 'vitest';
// @ts-expect-error plain .mjs without types
import { colourLines, cssNameLines, hardCodedNameLines, propertyDeclarationLines, rootAbsoluteLines } from './lint-paths.mjs';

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

test('lets tokens, words and anchors through the colour check', () => {
  const code = ['className="bg-popover text-text-muted"', "color: var(--brand)", 'href="#items"', 'to="/items#top"', "'tired-100'", 'label(x)', 'const sky = 1', 'w-100'];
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

test('reports the 1-based line number', () => {
  expect(colourLines('a\nb: #fff').map((hit: { line: number }) => hit.line)).toEqual([2]);
});
