import { describe, expect, it } from 'vitest';
import { goneNote, goneValues, nameProblem } from './saved-view-write';
import { openSearch, placed, queryOf, sameList, viewKind, withoutGone, type SavedView } from './saved-views';
import { searchToView, viewToSearch } from './view-url';

const view = (query: string, name = 'To review'): SavedView => ({ id: 'a', name, query });
const known = (names: readonly string[]) => (name: string) => ({ known: names.includes(name) });
// The project has these; `on-hold` and `spike` are gone.
const workflow = { status: known(['todo', 'in-progress']), type: known(['task']), priority: known(['high']) } as unknown as Parameters<typeof goneValues>[1];

describe('the address of an open view', () => {
  it('holds the saved query and the ID, and reads back as the query', () => {
    expect(openSearch(view('f.status=todo'))).toBe('f.status=todo&saved=a');
    expect(openSearch(view('view=roadmap&hidedone=1'))).toBe('view=roadmap&hidedone=1&saved=a');
    expect(queryOf({ view: 'f.status=todo&saved=a' })).toBe('f.status=todo');
    expect(queryOf({ view: 'saved=a' })).toBe('');
  });
});

describe('sameList', () => {
  it('ignores the order of parameters and values, the ID and spaces around the search', () => {
    expect(sameList('f.status=todo&f.status=in-progress&ready=1', 'ready=1&f.status=in-progress&f.status=todo&saved=a')).toBe(true);
    expect(sameList('q=drawer', 'q=%20drawer%20')).toBe(true);
    expect(sameList('hide=id&hide=type', 'hide=type&hide=id')).toBe(true);
  });

  it.each([
    ['search', 'q=a'],
    ['a filter', 'f.tags=web'],
    ['an exclusion', 'x.status=todo'],
    ['Ready', 'ready=1'],
    ['the scope', 'scope=x-1'],
    ['the sort', 'sort=-updatedAt'],
    ['a column', 'hide=id'],
    ['List or Roadmap', 'view=roadmap'],
    ['a Roadmap setting', 'hidedone=1']
  ])('differs by %s', (_what, query) => {
    expect(sameList(query, '')).toBe(false);
  });

  // A wide list hides the tags by itself, a narrow one Type, Blocked, Priority and ID too. A column the person switched counts at
  // either width, also where the other width would do the same by itself.
  it.each([
    ['show=type', 'a column switched on in a narrow list'],
    ['hide=type', 'a column switched off in a wide list'],
    ['show=tags', 'the tags switched on']
  ])('differs by %s (%s), whatever the width', (query) => {
    expect(sameList(query, '')).toBe(false);
  });

  it('takes a choice both widths make anyway as none', () => {
    expect(sameList('hide=tags', '')).toBe(true);
  });
});

it('says what a view filters: one status, Ready, the Roadmap, else the list', () => {
  const statuses = [{ name: 'in-progress' }, { name: 'todo' }, { name: 'completed' }];
  const kind = (query: string) => viewKind(query, statuses);
  expect(kind('f.status=todo&ready=1')).toEqual({ status: 'todo' });
  // What the Filter writes for one checked status: the others, unchecked (also one the project does not configure).
  expect(kind('x.status=completed&x.status=in-progress&x.status=on-hold')).toEqual({ status: 'todo' });
  expect(kind('x.status=completed')).toBe('list');
  expect(kind('f.status=todo&f.status=in-progress')).toBe('list');
  expect(kind('f.status=on-hold')).toBe('list');
  expect(kind('x.type=bug')).toBe('list');
  expect(kind('ready=1&view=roadmap')).toBe('ready');
  expect(kind('view=roadmap')).toBe('roadmap');
  expect(kind('view=waves&scope=demo-e002')).toBe('waves');
  expect(kind('view=board&containers=1')).toBe('board');
  expect(kind('q=a')).toBe('list');
  // Without a status choice a view filters none, also where the project has only one.
  expect(viewKind('q=a', [{ name: 'todo' }])).toBe('list');
});

describe('a saved board', () => {
  it('is the same view in any order of its parameters and another one after a setting changed', () => {
    expect(sameList('view=board&containers=1&f.type=bug', 'f.type=bug&containers=1&view=board&saved=v')).toBe(true);
    expect(sameList('view=board&containers=1', 'view=board')).toBe(false);
    expect(sameList('view=board&hidecol=draft&hidecol=todo', 'view=board&hidecol=todo&hidecol=draft')).toBe(true);
    expect(sameList('view=board&hidecol=draft', 'view=board')).toBe(false);
    expect(sameList('view=board&group=epic&lane=b&lane=a', 'lane=a&lane=b&view=board&group=epic')).toBe(true);
    expect(sameList('view=board&group=epic', 'view=board&group=type')).toBe(false);
  });
});

describe('values the project no longer has', () => {
  const query = 'f.status=on-hold&f.status=todo&x.type=spike&f.priority=high&f.tags=gone';

  it('names the statuses, types and priorities, never a tag', () => {
    expect(goneValues(query, workflow)).toEqual(['on-hold', 'spike']);
    expect(goneValues('f.status=todo&f.tags=gone', workflow)).toEqual([]);
  });

  it('takes them out of the list and keeps the rest', () => {
    const kept = withoutGone(searchToView({ view: query }), workflow);
    expect(viewToSearch(kept).view).toBe('f.priority=high&f.status=todo&f.tags=gone');
    const state = searchToView({ view: 'f.status=todo' });
    expect(withoutGone(state, workflow)).toBe(state);
  });

  it('says what was taken out', () => {
    expect(goneNote(['on-hold'])).toBe('“on-hold” no longer exists and was taken out of this view. Save to repair it.');
    expect(goneNote(['on-hold', 'spike'])).toBe('“on-hold” and “spike” no longer exist and were taken out of this view. Save to repair it.');
  });
});

it('refuses a name by the rules of the server, naming the view that has it', () => {
  const views = [view('', 'To review')];
  expect(nameProblem('', views)).toBe('Enter a name.');
  expect(nameProblem('é'.repeat(101), views)).toBe('A name has at most 100 characters.');
  expect(nameProblem('é'.repeat(100), views)).toBeUndefined();
  expect(nameProblem('to REVIEW', views)).toBe('A view named “To review” exists. Choose another name.');
  expect(nameProblem('Release', views)).toBeUndefined();
});

it('puts a view at a place: moved there, or put back, a place past the end is the end', () => {
  const views = ['a', 'b', 'c'].map((id) => ({ id, name: id, query: '' }));
  const ids = (list: SavedView[]) => list.map((v) => v.id).join('');
  expect(ids(placed(views, views[0]!, 2))).toBe('bca');
  expect(ids(placed(views, views[2]!, 0))).toBe('cab');
  expect(ids(placed(views, { id: 'd', name: 'd', query: '' }, 9))).toBe('abcd');
});
