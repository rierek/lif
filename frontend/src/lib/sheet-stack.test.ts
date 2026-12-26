import { describe, expect, it } from 'vitest';
import { docksBeside } from './sheet-stack';

describe('docksBeside', () => {
  it('docks one sheet only while the list keeps 22 rem beside it', () => {
    // 820 px with the collapsed navigation and 1024 px with the expanded one leave about 46 rem.
    expect([46, 50.9, 51, 62].map(docksBeside)).toEqual([false, false, true, true]);
  });
});
