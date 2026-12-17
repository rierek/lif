import { describe, expect, it } from 'vitest';
import { EMPTY_STATE, type DataViewState } from '@/components/data-view/data-view';
import { toItemFilter } from './item-filter';

const state = (patch: Partial<DataViewState>): DataViewState => ({ ...EMPTY_STATE, ...patch });

describe('toItemFilter', () => {
  it('is undefined for a view that sets nothing, also with sort, hidden columns and a blank search', () => {
    expect(toItemFilter(EMPTY_STATE)).toBeUndefined();
    expect(toItemFilter(state({ search: '   ', sort: [{ id: 'title', desc: true }], hidden: ['id'], mode: 'list' }))).toBeUndefined();
  });

  it('maps search, include and exclude values of the four fields', () => {
    const filter = toItemFilter(
      state({
        search: ' login ',
        facets: {
          status: { include: ['todo', 'in-progress'], exclude: [] },
          type: { include: [], exclude: ['epic'] },
          priority: { include: ['high'], exclude: ['low'] },
          tags: { include: ['ui'], exclude: ['wip'] }
        }
      })
    );
    expect(filter).toEqual({
      search: 'login',
      status: ['todo', 'in-progress'],
      excludeType: ['epic'],
      priority: ['high'],
      excludePriority: ['low'],
      tags: ['ui'],
      excludeTags: ['wip']
    });
  });

  it('maps the blocked and blocking flags and the scope', () => {
    expect(toItemFilter(state({ blocked: true }))).toEqual({ isBlocked: true });
    expect(toItemFilter(state({ blocking: true }))).toEqual({ hasBlocking: true });
    expect(toItemFilter(state({ scope: 'x-1' }))).toEqual({ descendantsOf: 'x-1' });
  });

  it('leaves out "no value" and a field the server does not know', () => {
    expect(toItemFilter(state({ facets: { priority: { include: [''], exclude: [] }, title: { include: ['a'], exclude: [] } } }))).toBeUndefined();
  });
});
