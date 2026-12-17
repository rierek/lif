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

  it('starts narrow with only status and title, writes nothing for that, and keeps a column choice of the URL on every width', () => {
    const narrow = searchToView({}, true);
    expect(narrow.hidden).toEqual(['type', 'priority', 'id', 'tags']);
    expect(viewToSearch(narrow, true).view).toBeUndefined();
    // A person shows Priority on a phone: that is written, and read back the same at any width.
    const chosen = { ...narrow, hidden: ['type', 'id', 'tags'] };
    const written = viewToSearch(chosen, true);
    expect(written.view).toBeDefined();
    expect(searchToView(written, true).hidden).toEqual(['type', 'id', 'tags']);
    expect(searchToView(written, false).hidden).toEqual(['type', 'id', 'tags']);
  });

  it('writes nothing when a column is shown and hidden again, whatever the order of the hidden list', () => {
    const narrow = searchToView({}, true);
    // Priority shown, then hidden again: the table puts it last.
    const again = { ...narrow, hidden: ['type', 'id', 'tags', 'priority'] };
    expect(viewToSearch(again, true).view).toBeUndefined();
    expect(viewToSearch({ ...searchToView({}), hidden: ['tags'] }).view).toBeUndefined();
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

  it('carries the open item beside the view, whichever comes first', () => {
    const search = parseSearch('?item=beans-ab12&f.status=todo&q=a%20b');
    expect(search).toEqual({ view: 'f.status=todo&q=a%20b', item: 'beans-ab12' });
    expect(stringifySearch(search)).toBe('?f.status=todo&q=a%20b&item=beans-ab12');
    expect(parseSearch(stringifySearch(search))).toEqual(search);
    expect(searchToView(search).facets.status.include).toEqual(['todo']);
    expect(stringifySearch({ item: 'x y' })).toBe('?item=x%20y');
  });

  it('writes a view change without touching the item, and the item without touching the view', () => {
    const state = searchToView({ view: 'f.status=todo' });
    expect(stringifySearch({ ...viewToSearch(state), item: 'a1' })).toBe('?f.status=todo&item=a1');
    expect(stringifySearch({ view: 'f.status=todo', item: undefined })).toBe('?f.status=todo');
    expect(parseSearch('?item=').item).toBeUndefined();
    expect(parseSearch('?item=%E0%A4%A&q=a')).toEqual({ view: 'q=a' });
  });
});
