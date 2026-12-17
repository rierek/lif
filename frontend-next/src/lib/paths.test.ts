import { afterEach, expect, test, vi } from 'vitest';

async function loadPaths(baseURI: string) {
  vi.stubGlobal('document', { baseURI });
  vi.resetModules();
  return import('./paths');
}

afterEach(() => vi.unstubAllGlobals());

test('at the origin root the basepath is "/" and api URLs sit under the root', async () => {
  const { basepath, apiUrl } = await loadPaths('http://h:1/');
  expect(basepath).toBe('/');
  expect(apiUrl('api/graphql')).toBe('http://h:1/api/graphql');
});

test('behind a prefix the basepath and api URLs keep the prefix', async () => {
  const { basepath, apiUrl } = await loadPaths('http://h:1/lif/');
  expect(basepath).toBe('/lif');
  expect(apiUrl('api/graphql')).toBe('http://h:1/lif/api/graphql');
  expect(apiUrl('/api/graphql')).toBe('http://h:1/lif/api/graphql');
});

test('a deep link reads the same app root: lif-serve sets the base per depth', async () => {
  const { basepath } = await loadPaths('http://h:1/lif/');
  expect(basepath).toBe('/lif');
});
