import { describe, expect, it, vi } from 'vitest';
import { CONFLICT_TEXTS, conflictBannerProps } from './conflict-banner-model';

describe('conflictBannerProps', () => {
  it('maps a conflict to one row per difference and wires Keep mine and Reload to the writer', () => {
    const keepMine = vi.fn();
    const reload = vi.fn();
    const props = conflictBannerProps(
      { state: 'conflict', differences: [{ field: 'title', disk: 'theirs', pending: 'mine' }, { field: 'tags', disk: 'a', pending: 'a, b' }] },
      { keepMine, reload }
    )!;
    expect(props.texts).toBe(CONFLICT_TEXTS);
    expect(props.differences).toEqual([
      { key: 'title', label: 'Title', disk: 'theirs', pending: 'mine' },
      { key: 'tags', label: 'Tags', disk: 'a', pending: 'a, b' }
    ]);
    props.onKeepMine();
    props.onReload();
    expect([keepMine, reload].map((fn) => fn.mock.calls.length)).toEqual([1, 1]);
  });

  it('names linked items by their title, under the labels of the form', () => {
    const view = { state: 'conflict', differences: [{ field: 'blocked by', disk: '', pending: 'x-1, x-2' }] } as const;
    const banner = conflictBannerProps({ ...view, differences: [...view.differences] }, { keepMine: vi.fn(), reload: vi.fn() }, [], undefined, (id) => (id === 'x-1' ? 'First' : id));
    expect(banner!.differences).toEqual([{ key: 'blocked by', label: 'Blocked by', disk: '', pending: 'First, x-2' }]);
  });

  it('shows no banner for any other state', () => {
    const actions = { keepMine: vi.fn(), reload: vi.fn() };
    for (const view of [{ state: 'idle' }, { state: 'saving' }, { state: 'failed', message: 'x' }, { state: 'gone', patch: {} }] as const) {
      expect(conflictBannerProps(view, actions)).toBeNull();
    }
  });
});
