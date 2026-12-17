import { expect, test } from 'vitest';
// @ts-expect-error plain .mjs without types
import { hardCodedNameLines, rootAbsoluteLines } from './lint-paths.mjs';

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

test('flags a built-in status or type name as a whole string literal', () => {
  for (const name of ['todo', 'in-progress', 'completed', 'scrapped', 'draft', 'milestone', 'epic', 'feature', 'bug', 'task']) {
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
