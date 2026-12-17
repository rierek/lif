import { describe, expect, it } from 'vitest';
import { parseSearch, searchToView, stringifySearch, viewToSearch } from './view-url';

describe('view URL', () => {
  it('keeps repeated parameters through the router codec', () => {
    const search = parseSearch('?f.status=todo&f.status=draft&q=a%20b');
    expect(stringifySearch(search)).toBe('?f.status=todo&f.status=draft&q=a%20b');
    expect(searchToView(search as { view: string }).facets.status.include).toEqual(['todo', 'draft']);
  });

  it('writes nothing for the start view', () => {
    const start = searchToView({});
    expect(start.hidden).toEqual(['tags']);
    expect(viewToSearch(start).view).toBeUndefined();
    expect(stringifySearch(viewToSearch(start))).toBe('');
  });

  it('falls back to the default for a parameter it cannot read', () => {
    const view = searchToView({ view: 'mode=nope&blocked=maybe&sort=-&scope=' });
    expect(view).toMatchObject({ mode: 'table', blocked: false, sort: [], scope: null });
  });
});
