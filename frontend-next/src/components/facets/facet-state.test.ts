import { describe, expect, it } from 'vitest';
import { EMPTY_STATE } from '@/components/data-view/data-view';
import { clearFilters, isFiltered, tagOptions, toggleFacet } from './facet-state';

describe('toggleFacet', () => {
  it('adds and drops a value, and drops the field when it is empty', () => {
    const on = toggleFacet(EMPTY_STATE, 'status', 'include', 'todo');
    expect(on.facets).toEqual({ status: { include: ['todo'], exclude: [] } });
    expect(toggleFacet(on, 'status', 'include', 'todo').facets).toEqual({});
  });

  it('moves a value between "only" and "not", never both', () => {
    let s = toggleFacet(EMPTY_STATE, 'status', 'include', 'todo');
    s = toggleFacet(s, 'status', 'include', 'done');
    s = toggleFacet(s, 'status', 'exclude', 'todo');
    expect(s.facets.status).toEqual({ include: ['done'], exclude: ['todo'] });
    s = toggleFacet(s, 'status', 'include', 'todo');
    expect(s.facets.status).toEqual({ include: ['done', 'todo'], exclude: [] });
  });
});

describe('isFiltered and clearFilters', () => {
  it('see every kind of filter, and keep sort, columns and mode', () => {
    const base = { ...EMPTY_STATE, sort: [{ id: 'title', desc: false }], hidden: ['id'], mode: 'list' as const };
    expect(isFiltered(base)).toBe(false);
    for (const patch of [{ search: 'a' }, { blocked: true }, { blocking: true }, { scope: 'x' }, { facets: { type: { include: ['a'], exclude: [] } } }]) {
      const s = { ...base, ...patch };
      expect(isFiltered(s)).toBe(true);
      expect(clearFilters(s)).toEqual(base);
    }
  });
});

describe('tagOptions', () => {
  it('lists each tag once, sorted', () => {
    expect(tagOptions([{ tags: ['ui', 'api2'] }, { tags: [] }, { tags: ['api10', 'ui', 'api2'] }])).toEqual(['api2', 'api10', 'ui']);
  });
});
