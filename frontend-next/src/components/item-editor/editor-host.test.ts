import { describe, expect, it } from 'vitest';
import { canSave, editorValue, keepMineEtag, reduce, type HostAction, type HostState, type Version } from './editor-host';

const v = (body: string, etag: string): Version => ({ body, etag });
const server = (body: string, etag: string): HostAction => ({ type: 'server', item: v(body, etag), rowEtag: etag });
const typed = (text: string): HostAction => ({ type: 'typed', text });
const run = (...actions: HostAction[]) => actions.reduce<HostState | null>(reduce, null) as HostState;
const loaded = server('one', 'e1');

describe('body editor host', () => {
  it('gives the editor the draft as value', () => {
    expect(editorValue(run(loaded, typed('mine')))).toBe('mine');
  });

  it('takes a server body into a clean draft only', () => {
    expect(run(loaded, server('two', 'e2')).draft).toBe('two');
    expect(run(loaded, typed('mine'), server('two', 'e2')).draft).toBe('mine');
  });

  it('returns the same state for the version it already has', () => {
    const state = run(loaded, typed('mine'));
    expect(reduce(state, loaded)).toBe(state);
  });

  it('adopts a server body that equals the draft without a conflict', () => {
    const state = run(loaded, typed('mine'), server('mine', 'e2'));
    expect(state).toMatchObject({ base: v('mine', 'e2'), draft: 'mine', conflict: false });
  });

  it('sets the new base and a conflict on a dirty draft', () => {
    const state = run(loaded, typed('mine'), server('two', 'e2'));
    expect(state).toMatchObject({ base: v('two', 'e2'), draft: 'mine', conflict: true });
  });

  it('sets a conflict when typing overtakes the new body (server then typed, no shown)', () => {
    const state = run(loaded, server('two', 'e2'), typed('one!'));
    expect(state).toMatchObject({ base: v('two', 'e2'), draft: 'one!', conflict: true });
    expect(run(loaded, server('two', 'e2'), { type: 'shown' }, typed('two!')).conflict).toBe(false);
  });

  it('discards the draft on reload', () => {
    const state = run(loaded, typed('mine'), server('two', 'e2'), { type: 'reload' });
    expect(state).toMatchObject({ draft: 'two', conflict: false });
  });

  it('cannot save in a conflict and offers the newest etag for Keep mine', () => {
    const state = run(loaded, typed('mine'), server('two', 'e2'));
    expect(canSave(state)).toBe(false);
    expect(keepMineEtag(state)).toBe('e2');
    expect(canSave(run(loaded, typed('mine')))).toBe(true);
  });

  it('does not let a save move base back or clear a newer conflict', () => {
    const late = run(loaded, typed('mine'), server('theirs', 'e3'), { type: 'saved', item: v('mine', 'e2'), sent: v('mine', 'e1') });
    expect(late).toMatchObject({ base: v('theirs', 'e3'), draft: 'mine', conflict: true });
    // The echo of the save itself, normalised, is no conflict.
    const echo = run(loaded, typed('mine'), server('mine\n', 'e2'), { type: 'saved', item: v('mine\n', 'e2'), sent: v('mine', 'e1') });
    expect(echo).toMatchObject({ base: v('mine\n', 'e2'), draft: 'mine\n', conflict: false });
    // Keep mine: sent against the newest version, so it resolves the conflict.
    const kept = run(loaded, typed('mine'), server('theirs', 'e2'), { type: 'saved', item: v('mine', 'e3'), sent: v('mine', 'e2') });
    expect(kept).toMatchObject({ base: v('mine', 'e3'), conflict: false });
  });

  it('ignores a server item that is older than its row', () => {
    const state = run(loaded);
    expect(reduce(state, { type: 'server', item: v('old', 'e0'), rowEtag: 'e1' })).toBe(state);
  });

  it('keeps the draft of a deleted item', () => {
    expect(run(loaded, typed('mine'), { type: 'deleted' })).toMatchObject({ draft: 'mine', deleted: true });
  });

  it('clears deleted when the item appears again', () => {
    const gone: HostAction[] = [loaded, typed('mine'), { type: 'deleted' }];
    expect(run(...gone, loaded)).toMatchObject({ draft: 'mine', deleted: false });
    expect(run(...gone, { type: 'found' })).toMatchObject({ draft: 'mine', deleted: false });
    expect(run({ type: 'deleted' }, { type: 'found' })).toBeNull();
  });
});
