import { describe, expect, it } from 'vitest';
import { sameList } from './saved-views';
import { parseSearch, readPage, roadmapRedirect, searchToView, stringifySearch, viewToSearch, withPage } from './view-url';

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

  it('starts narrow with only status and title and writes nothing for that', () => {
    const narrow = searchToView({}, true);
    expect(narrow.hidden).toEqual(['type', 'blocked', 'priority', 'id', 'tags']);
    expect(viewToSearch(narrow, true).view).toBeUndefined();
  });

  it('writes a column choice as the difference from the default of the width, so the choice survives a change of width', () => {
    const narrow = searchToView({}, true);
    // Narrow: ID shown. Only `show=id` is written; wide, the defaults of the wide view stay and ID is shown.
    const written = viewToSearch({ ...narrow, hidden: ['type', 'blocked', 'priority', 'tags'] }, true);
    expect(written.view).toBe('show=id');
    expect(searchToView(written, true).hidden).toEqual(['type', 'blocked', 'priority', 'tags']);
    expect(searchToView(written, false).hidden).toEqual(['tags']);
    // Wide: Priority hidden. Only `hide=priority`; narrow it adds nothing new to the narrow default.
    const wide = viewToSearch({ ...searchToView({}), hidden: ['tags', 'priority'] });
    expect(wide.view).toBe('hide=priority');
    expect(searchToView(wide, false).hidden).toEqual(['tags', 'priority']);
    expect(searchToView(wide, true).hidden).toEqual(['type', 'blocked', 'priority', 'id', 'tags']);
  });

  it('writes nothing when a column is shown and hidden again, whatever the order of the hidden list', () => {
    const narrow = searchToView({}, true);
    expect(viewToSearch({ ...narrow, hidden: ['type', 'id', 'tags', 'blocked', 'priority'] }, true).view).toBeUndefined();
    expect(viewToSearch({ ...searchToView({}), hidden: ['tags'] }).view).toBeUndefined();
  });

  it('keeps a choice made at the other width through a change, until the person undoes it', () => {
    // Phone: ID shown (show=id). Widen and press Blocked: ID is a wide default, yet show=id stays.
    const wide = { ...searchToView({ view: 'show=id' }, false), ready: true };
    expect(viewToSearch(wide, false, { view: 'show=id' }).view).toBe('ready=1&show=id');
    // Narrow again: ID is shown. Hiding it undoes the choice.
    const narrow = searchToView({ view: 'ready=1&show=id' }, true);
    expect(narrow.hidden).toEqual(['type', 'blocked', 'priority', 'tags']);
    expect(viewToSearch({ ...narrow, hidden: [...narrow.hidden, 'id'] }, true, { view: 'ready=1&show=id' }).view).toBe('ready=1');
    // Desk: Priority hidden (hide=priority). Narrow it is a default; a change keeps hide=priority, and showing it drops it.
    const phone = { ...searchToView({ view: 'hide=priority' }, true), ready: true };
    expect(viewToSearch(phone, true, { view: 'hide=priority' }).view).toBe('ready=1&hide=priority');
    expect(viewToSearch({ ...phone, hidden: phone.hidden.filter((id) => id !== 'priority') }, true, { view: 'hide=priority' }).view).toBe('ready=1&show=priority');
    const deskAgain = { ...searchToView({ view: 'hide=priority' }, false), hidden: ['tags'] };
    expect(viewToSearch(deskAgain, false, { view: 'hide=priority' }).view).toBeUndefined();
  });

  it('lets hide win over show for one column, and carries a column id it does not know', () => {
    expect(searchToView({ view: 'show=id&hide=id' }, true).hidden).toContain('id');
    expect(searchToView({ view: 'show=id&hide=id' }, false).hidden).toContain('id');
    const odd = searchToView({ view: 'hide=nope&show=nada' }, false);
    expect(odd.hidden).toEqual(['tags', 'nope']);
    // `hide=nope` stays while it is hidden; `show=nada` stays while it is visible (always, it is no column). Both are the person's text.
    expect(viewToSearch(odd, false, { view: 'hide=nope&show=nada' }).view).toBe('hide=nope&show=nada');
  });

  it('still reads an old link with a full hide list, and an empty hide hides nothing more than the default', () => {
    expect(searchToView({ view: 'hide=type&hide=id&hide=tags' }).hidden).toEqual(['tags', 'type', 'id']);
    expect(searchToView({ view: 'hide=' }).hidden).toEqual(['tags']);
  });

  it('falls back to the default for a parameter it cannot read', () => {
    const view = searchToView({ view: 'mode=nope&ready=maybe&sort=-&scope=' });
    expect(view).toMatchObject({ mode: 'table', ready: false, sort: [], scope: null });
  });

  it('drops the relevance key of the old sort control', () => {
    expect(searchToView({ view: 'sort=relevance' }).sort).toEqual([]);
    expect(searchToView({ view: 'sort=-relevance&sort=title' }).sort).toEqual([{ id: 'title', desc: false }]);
  });

  it('keeps the manual order only alone and no key that orders nothing', () => {
    const ids = (view: string) => searchToView({ view }).sort.map((key) => key.id);
    expect([ids('sort=order'), ids('sort=order&sort=title'), ids('sort=bogus&sort=updated')]).toEqual([['order'], ['title'], ['updated']]);
  });

  it('drops a facet field the server cannot filter on, and a value that is both only and not', () => {
    const view = searchToView({ view: 'f.status=todo&f.status=draft&x.status=draft&f.color=red&x.color=blue&f.type=task&x.type=task' });
    expect(view.facets).toEqual({ status: { include: ['todo'], exclude: [] } });
  });

  it('carries the open item beside the view, whichever comes first', () => {
    const search = parseSearch('?item=beans-ab12&f.status=todo&q=a%20b');
    expect(search).toEqual({ view: 'f.status=todo&q=a%20b', item: ['beans-ab12'] });
    expect(stringifySearch(search)).toBe('?f.status=todo&q=a%20b&item=beans-ab12');
    expect(parseSearch(stringifySearch(search))).toEqual(search);
    expect(searchToView(search).facets.status.include).toEqual(['todo']);
    expect(stringifySearch({ item: ['x y'] })).toBe('?item=x%20y');
  });

  it('keeps the form of a new item beside the view and the drawers', () => {
    const search = parseSearch('?f.status=todo&item=a&new=1&parent=a');
    expect(search).toEqual({ view: 'f.status=todo', item: ['a'], new: true, parent: 'a' });
    expect(stringifySearch(search)).toBe('?f.status=todo&item=a&new=1&parent=a');
    // A parent without the form is nothing.
    expect(stringifySearch({ parent: 'a' })).toBe('');
  });

  it('holds the stack of drawers as repeated item parameters, the first step first', () => {
    const search = parseSearch('?item=a1&q=x&item=b%202&item=&item=%E0%A4%A&item=c3');
    expect(search).toEqual({ view: 'q=x', item: ['a1', 'b 2', 'c3'] });
    expect(stringifySearch(search)).toBe('?q=x&item=a1&item=b%202&item=c3');
    expect(stringifySearch({ item: [] })).toBe('');
  });

  it('writes a view change without touching the item, and the item without touching the view', () => {
    const state = searchToView({ view: 'f.status=todo' });
    expect(stringifySearch({ ...viewToSearch(state), item: ['a1'] })).toBe('?f.status=todo&item=a1');
    expect(stringifySearch({ view: 'f.status=todo', item: undefined })).toBe('?f.status=todo');
    expect(parseSearch('?item=').item).toBeUndefined();
    expect(parseSearch('?item=%E0%A4%A&q=a')).toEqual({ view: 'q=a' });
  });

  it('writes the page settings beside the data view and nothing for the defaults', () => {
    const list = { view: 'q=a&f.status=todo' };
    expect(withPage(list, readPage(list)).view).toBe('q=a&f.status=todo');
    const roadmap = withPage(list, { view: 'roadmap', group: null, lanes: [], hiddenColumns: [], statusOrder: [], columnOrder: [], containers: false, hideDone: true, fold: false, progress: false, path: true, redundant: false, saved: 'v-1' });
    expect(roadmap.view).toBe('q=a&f.status=todo&view=roadmap&hidedone=1&fold=0&progress=0&saved=v-1');
    expect(readPage(roadmap)).toEqual({ view: 'roadmap', group: null, lanes: [], hiddenColumns: [], statusOrder: [], columnOrder: [], containers: false, hideDone: true, fold: false, progress: false, path: true, redundant: false, saved: 'v-1' });
    const board = withPage(list, { ...readPage(list), view: 'board', group: 'epic', lanes: ['e-2', 'none', 'e-2'], hiddenColumns: ['scrapped', 'draft', 'scrapped'], containers: true });
    expect(board.view).toBe('q=a&f.status=todo&view=board&group=epic&lane=e-2&lane=none&hidecol=draft&hidecol=scrapped&containers=1');
    expect(readPage(board)).toMatchObject({ view: 'board', group: 'epic', lanes: ['e-2', 'none'], hiddenColumns: ['draft', 'scrapped'], containers: true });
    // The hidden columns of the board and of the table never mix.
    expect(searchToView(board).hidden).toEqual(searchToView(list).hidden);
    const waves = withPage(list, { ...readPage(list), view: 'waves', path: false, redundant: true });
    expect(waves.view).toBe('q=a&f.status=todo&view=waves&path=0&redundant=1');
    expect(readPage(waves)).toMatchObject({ view: 'waves', path: false, redundant: true });
    expect(searchToView(roadmap).search).toBe('a');
    expect(readPage({ view: 'view=calendar' }).view).toBe('list');
    expect(readPage({}).view).toBe('list');
  });

  it('criterion 3: keeps the order of the columns as written, and a saved view counts another order as changed', () => {
    const board = withPage({}, { ...readPage({}), view: 'board', statusOrder: ['todo', 'draft', 'todo'] });
    expect(board.view).toBe('view=board&statusorder=todo&statusorder=draft');
    expect(readPage(board).statusOrder).toEqual(['todo', 'draft']);
    expect(sameList(board.view!, 'statusorder=todo&statusorder=draft&view=board')).toBe(true);
    expect(sameList(board.view!, 'view=board&statusorder=draft&statusorder=todo')).toBe(false);
    expect(sameList(board.view!, 'view=board')).toBe(false);
    const list = withPage({}, { ...readPage({}), columnOrder: ['id', 'title'] });
    expect(list.view).toBe('colorder=id&colorder=title');
    expect(sameList(list.view!, 'colorder=title&colorder=id')).toBe(false);
  });

  // The queries of the starter views the server answers without a views.yml (pkg/views Starter, whose test pins the same strings).
  it('reads each starter view query and writes it back as it stands, at both widths', () => {
    for (const query of ['ready=1', 'f.status=in-progress', 'f.status=to-review', 'view=roadmap']) {
      for (const narrow of [false, true]) {
        const search = { view: query };
        // As the items page writes a change: the data view, then the page settings.
        expect(withPage(viewToSearch(searchToView(search, narrow), narrow, search), readPage(search)).view).toBe(query);
      }
    }
    expect(searchToView({ view: 'ready=1' }).ready).toBe(true);
    expect(searchToView({ view: 'f.status=to-review' }).facets.status).toEqual({ include: ['to-review'], exclude: [] });
    expect(readPage({ view: 'view=roadmap' }).view).toBe('roadmap');
  });

  it('turns an old /roadmap link into the items page with its keys; layout=list becomes the List view', () => {
    expect(roadmapRedirect({ view: 'hidedone=1&q=a', item: ['x-1'] })).toEqual({ view: 'q=a&view=roadmap&hidedone=1', item: ['x-1'] });
    expect(roadmapRedirect({})).toEqual({ view: 'view=roadmap' });
    expect(roadmapRedirect({ view: 'layout=list&q=a' }).view).toBe('q=a');
  });

  it('reads the old blocked=1 and blocking=1 switches as the fields of that name set to Yes, and writes them as fields', () => {
    const state = searchToView({ view: 'blocked=1&blocking=1&ready=1' });
    expect(state.ready).toBe(true);
    expect(state.facets.blocked).toEqual({ include: ['Yes'], exclude: [] });
    expect(state.facets.blocking).toEqual({ include: ['Yes'], exclude: [] });
    expect(viewToSearch(state).view).toBe('ready=1&f.blocked=Yes&f.blocking=Yes');
  });
});
