import { describe, expect, it } from 'vitest';
import { arrive, changesSince, leave, NEW_VISIT_MS, parseRecord, versionsOf } from './visit';

const item = (id: string, etag: string, status = 'a', updatedAt?: string) => ({ id, etag, status, updatedAt });
const T = 1_000_000_000;

describe('the visit rule', () => {
  const first = versionsOf([item('x', '1'), item('y', '1')]);

  it('has no earlier visit on the first one and keeps it that way for a reload', () => {
    const record = arrive(null, first, T);
    expect(record.base).toBeNull();
    expect(arrive(record, first, T + 1_000)).toEqual(record);
  });

  it('begins a new visit only 30 minutes after Start was last seen, comparing with what was seen then', () => {
    const seen = leave(null, first, T);
    expect(arrive(seen, first, T + NEW_VISIT_MS - 1).base).toBeNull();
    const next = arrive(seen, versionsOf([item('x', '2')]), T + NEW_VISIT_MS);
    expect(next.base).toEqual({ at: T, rows: first });
    // A second tab, or a reload, shortly after: the same list.
    expect(arrive(next, versionsOf([item('x', '3')]), T + NEW_VISIT_MS + 5).base).toEqual(next.base);
    // A visit that was never left (the browser was killed) shows too much next time, never too little.
    expect(arrive(next, versionsOf([item('x', '3')]), T + 3 * NEW_VISIT_MS).base!.rows).toEqual(first);
  });

  it('takes a damaged record for none', () => {
    const last = { at: T, rows: first };
    expect(parseRecord(JSON.stringify({ base: null, last }))).toEqual({ base: null, last });
    for (const damaged of [{ base: { at: T }, last }, { base: 'yesterday', last }, { base: { rows: first }, last }, { base: null, last: { rows: first } }, { base: null, last: { at: T, rows: 'x' } }, { base: null, last: { at: 1e300, rows: first } }]) {
      expect(parseRecord(JSON.stringify(damaged)), JSON.stringify(damaged)).toBeNull();
    }
    expect([parseRecord('{'), parseRecord(null)]).toEqual([null, null]);
  });

  it('takes a record that shares no item with the store for no record', () => {
    const other = leave(null, versionsOf([item('other', '1')]), T);
    expect(arrive(other, first, T + NEW_VISIT_MS).base).toBeNull();
  });

  it('finds changes by version, whatever the times say, and counts what is gone', () => {
    const base = versionsOf([item('same', '1'), item('hand', '1'), item('moved', '1', 'a'), item('gone', '1')]);
    const { changed, gone } = changesSince(base, [
      item('same', '1', 'a', '2030-01-01'),
      // Edited by hand or pulled: an older time, or none.
      item('hand', '2', 'a'),
      item('moved', '2', 'b', '2020-01-01'),
      item('made', '1', 'a', '2021-01-01')
    ]);
    expect(changed.map((c) => [c.row.id, c.change])).toEqual([
      ['made', { kind: 'new' }],
      ['moved', { kind: 'status', was: 'a' }],
      ['hand', { kind: 'edited' }]
    ]);
    expect(gone).toBe(1);
  });

  it('orders changes of the same time by ID, whatever order they came in', () => {
    const rows = [item('b', '1', 'a', 't'), item('c', '1', 'a', 't'), item('a', '1', 'a', 't')];
    expect(changesSince({}, rows).changed.map((c) => c.row.id)).toEqual(['a', 'b', 'c']);
  });
});
