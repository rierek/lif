import { expect, test } from 'vitest';
// @ts-expect-error plain .mjs without types
import { rootAbsoluteLines } from './lint-paths.mjs';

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
