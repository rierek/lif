import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { checkedRows, pruneChecked } from './bulk-model';

const row = (id: string) => ({ id }) as Row;

describe('pruneChecked', () => {
  it('drops the keys of rows the list no longer shows', () => {
    const checked = new Set(['a', 'b', 'gone']);
    expect([...pruneChecked(checked, [row('a'), row('b'), row('c')])]).toEqual(['a', 'b']);
  });

  it('returns the same set when every key is shown, so a render does not loop', () => {
    const checked = new Set(['a']);
    expect(pruneChecked(checked, [row('a'), row('b')])).toBe(checked);
  });

  it('checkedRows keeps the list order, not the order of checking', () => {
    expect(checkedRows(new Set(['b', 'a']), [row('a'), row('b'), row('c')]).map((r) => r.id)).toEqual(['a', 'b']);
  });
});
