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

  it('drops the relevance key of the old sort control', () => {
    expect(searchToView({ view: 'sort=relevance' }).sort).toEqual([]);
    expect(searchToView({ view: 'sort=-relevance&sort=title' }).sort).toEqual([{ id: 'title', desc: false }]);
  });

  it('drops a facet field the server cannot filter on, and a value that is both only and not', () => {
    const view = searchToView({ view: 'f.status=todo&f.status=draft&x.status=draft&f.color=red&x.color=blue&f.type=task&x.type=task' });
    expect(view.facets).toEqual({ status: { include: ['todo'], exclude: [] } });
  });
});
