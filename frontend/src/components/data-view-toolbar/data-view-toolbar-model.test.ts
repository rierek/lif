import { describe, expect, it } from 'vitest';
import type { Column } from '@/components/data-table/data-table';
import { EMPTY_STATE } from '@/components/data-view/data-view';
import { checkedOf, domainOf, resetField } from './data-view-toolbar-model';
import { withChecked } from './data-view-toolbar-popover-model';

const status: Column<{ status: string }> = { id: 'status', title: 'Status', order: ['draft', 'todo', 'done'], value: (r) => r.status, facet: (r) => [r.status] };
const rows = [{ status: 'todo' }];
const domain = ['draft', 'todo', 'done'];

describe('checkbox filter model', () => {
  it('lists the whole domain of the column, with a hit or not, and every value the choice names', () => {
    expect(domainOf(rows, [status], EMPTY_STATE, 'status')).toEqual(domain);
    const named = { ...EMPTY_STATE, facets: { status: { include: [], exclude: ['gone'] } } };
    expect(domainOf(rows, [status], named, 'status')).toEqual([...domain, 'gone']);
  });

  it('shows every value without a choice, and every value but the excluded ones with one', () => {
    expect(checkedOf(undefined, domain)).toEqual(domain);
    expect(checkedOf({ include: [], exclude: ['todo'] }, domain)).toEqual(['draft', 'done']);
  });

  it('a value that is new to the data shows: it is in no exclude list', () => {
    expect(checkedOf({ include: [], exclude: ['todo'] }, [...domain, 'review'])).toEqual(['draft', 'done', 'review']);
  });

  it('reads an old include link as "only these checked", less the excluded', () => {
    expect(checkedOf({ include: ['todo', 'done'], exclude: [] }, domain)).toEqual(['todo', 'done']);
    expect(checkedOf({ include: ['todo', 'done'], exclude: ['done'] }, domain)).toEqual(['todo']);
  });

  it('writes the unchecked values as the exclude list; the next change turns an include link into excludes', () => {
    const old = { ...EMPTY_STATE, facets: { status: { include: ['todo', 'done'], exclude: [] } } };
    const next = withChecked(old, 'status', domain, ['todo']);
    expect(next.facets.status).toEqual({ include: [], exclude: ['draft', 'done'] });
  });

  it('All checked drops the choice; None excludes every value; reset drops the field', () => {
    expect(withChecked(EMPTY_STATE, 'status', domain, domain).facets).toEqual({});
    expect(withChecked(EMPTY_STATE, 'status', domain, []).facets.status).toEqual({ include: [], exclude: domain });
    expect(resetField({ ...EMPTY_STATE, facets: { status: { include: [], exclude: ['todo'] } } }, 'status').facets).toEqual({});
  });
});
