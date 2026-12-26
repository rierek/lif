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

  it('maps the Blocked and Blocking fields (Yes and No) and the scope', () => {
    const field = (id: string, choice: { include: string[]; exclude: string[] }) => state({ facets: { [id]: choice } });
    expect(toItemFilter(field('blocked', { include: ['Yes'], exclude: [] }))).toEqual({ isBlocked: true });
    expect(toItemFilter(field('blocked', { include: [], exclude: ['Yes'] }))).toEqual({ isBlocked: false });
    expect(toItemFilter(field('blocking', { include: ['Yes'], exclude: [] }))).toEqual({ hasBlocking: true });
    expect(toItemFilter(field('blocking', { include: [], exclude: ['Yes'] }))).toEqual({ noBlocking: true });
    expect(toItemFilter(state({ scope: 'x-1' }))).toEqual({ descendantsOf: 'x-1' });
  });

  it('finds nothing when the Yes/No boxes leave no row, and does not filter when both show', () => {
    expect(toItemFilter(state({ facets: { blocked: { include: [], exclude: ['Yes', 'No'] } } }))).toEqual({ hasParent: true, noParent: true });
    expect(toItemFilter(state({ facets: { blocked: { include: ['Yes', 'No'], exclude: [] } } }))).toBeUndefined();
  });

  it('leaves out "no value" and a field the server does not know', () => {
    expect(toItemFilter(state({ facets: { priority: { include: [''], exclude: [] }, title: { include: ['a'], exclude: [] } } }))).toBeUndefined();
  });

  describe('Ready', () => {
    it('asks the server for the rule of the CLI with one field, and nothing else', () => {
      expect(toItemFilter(state({ ready: true }))).toEqual({ ready: true });
    });

    it('keeps the other fields beside it', () => {
      expect(toItemFilter(state({ ready: true, search: 'a', facets: { type: { include: [], exclude: ['bug'] } } }))).toEqual({ ready: true, search: 'a', excludeType: ['bug'] });
    });

    it('sends Blocked: Yes with it, which the server answers with nothing', () => {
      expect(toItemFilter(state({ ready: true, facets: { blocked: { include: ['Yes'], exclude: [] } } }))).toEqual({ ready: true, isBlocked: true });
    });
  });
});
