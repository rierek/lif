import { describe, expect, it } from 'vitest';
import { canSave, editorValue, keepMineEtag, reduce, type HostAction, type HostState, type Version } from './editor-host';

const v = (body: string, etag: string): Version => ({ body, etag });
const server = (body: string, etag: string): HostAction => ({ type: 'server', item: v(body, etag), rowEtag: etag });
const typed = (text: string): HostAction => ({ type: 'typed', text });
const shown = (value: string): HostAction => ({ type: 'shown', value });
const saving = (body: string, etag: string): HostAction => ({ type: 'saving', sent: v(body, etag) });
const saved = (body: string, etag: string, sent: Version): HostAction => ({ type: 'saved', item: v(body, etag), sent });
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
    expect(run(loaded, server('two', 'e2'), shown('two'), typed('two!')).conflict).toBe(false);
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

  it('keeps a conflict while the user goes on typing', () => {
    expect(run(loaded, typed('mine'), server('two', 'e2'), typed('mine!')).conflict).toBe(true);
  });

  it('keeps text typed during a save', () => {
    const state = run(loaded, typed('mine'), typed('mine more'), saved('mine', 'e2', v('mine', 'e1')));
    expect(state.draft).toBe('mine more');
  });

  it('shows a conflict for a refused save', () => {
    expect(canSave(run(loaded, typed('mine'), { type: 'conflict' }))).toBe(false);
  });

  it('takes the own echo as base and leaves newer typing alone', () => {
    const start = [loaded, typed('one X'), saving('one X', 'e1')];
    expect(run(...start, typed('one'), server('one X', 'e2'))).toMatchObject({ base: v('one X', 'e2'), draft: 'one', conflict: false });
    expect(run(...start, typed('one XY'), server('one X', 'e2'))).toMatchObject({ draft: 'one XY', conflict: false });
    // The store drops a trailing newline.
    expect(run(loaded, typed('a\n'), saving('a\n', 'e1'), typed('a\nb'), server('a', 'e2')).conflict).toBe(false);
  });

  it('knows an echo that lost one of several trailing newlines', () => {
    const state = run(loaded, typed('a\n\n'), saving('a\n\n', 'e1'), typed('a\n\nb'), server('a\n', 'e2'));
    expect(state).toMatchObject({ draft: 'a\n\nb', conflict: false });
    // Only the sent text loses one: a body with more of them is foreign.
    expect(run(loaded, typed('a'), saving('a', 'e1'), server('a\n', 'e2')).own).toEqual([]);
  });

  it('forgets both tries when the retry of a failed save is answered', () => {
    const state = run(loaded, saving('a', 'e1'), { type: 'failed' }, saving('a', 'e1'), saved('a', 'e2', v('a', 'e1')));
    expect(state.own).toEqual([]);
  });

  it('raises a conflict for a foreign body while a save runs', () => {
    const state = run(loaded, typed('mine'), saving('mine', 'e1'), server('theirs', 'e2'));
    expect(state).toMatchObject({ draft: 'mine', conflict: true, own: [] });
  });

  it('knows the echo of a failed save that did land, also after a refused retry', () => {
    const lost = [loaded, typed('mine'), saving('mine', 'e1'), { type: 'failed' } as const, typed('mine!')];
    expect(run(...lost, server('mine', 'e2'))).toMatchObject({ base: v('mine', 'e2'), draft: 'mine!', conflict: false });
    expect(run(...lost, saving('mine!', 'e1'), { type: 'conflict' }, server('mine', 'e2')).conflict).toBe(false);
    expect(run(...lost, saving('mine!', 'e1'), { type: 'conflict' }).own).toEqual(['mine']);
  });

  it('keeps a later save known when an earlier one is answered', () => {
    const state = run(loaded, saving('a', 'e1'), saving('b', 'e1'), saved('a', 'e2', v('a', 'e1')));
    expect(state.own).toEqual(['b']);
  });

  it('clears unseen only for the body the editor shows', () => {
    const two = [loaded, server('two', 'e2'), server('three', 'e3')];
    expect(run(...two, shown('two'), typed('two!')).conflict).toBe(true);
    expect(run(...two, shown('three'), typed('three!')).conflict).toBe(false);
  });

  it('is no longer unseen after typing or reload', () => {
    expect(run(loaded, server('two', 'e2'), typed('one!')).unseen).toBe(false);
    expect(run(loaded, server('two', 'e2'), { type: 'reload' }, typed('two!')).conflict).toBe(false);
  });

  it('ends a conflict when it adopts a server body', () => {
    expect(run(loaded, typed('mine'), server('two', 'e2'), server('mine', 'e3')).conflict).toBe(false);
    expect(run(loaded, { type: 'conflict' }, server('two', 'e2')).conflict).toBe(false);
  });

  it('works with LF line endings', () => {
    expect(run(server('a\r\nb\rc', 'e1')).draft).toBe('a\nb\nc');
    expect(run(loaded, typed('a\nb'), saved('a\r\nb', 'e2', v('a\nb', 'e1'))).base.body).toBe('a\nb');
  });

  it('knows an item deleted before its first load', () => {
    expect(run({ type: 'deleted' })).toMatchObject({ deleted: true, draft: '' });
  });
});

// A random view, user, server and second writer. Every body is unique text, so
// membership in `seen` means the user had exactly that version in the editor.
describe('body editor host, random runs', () => {
  it('loses no typed text and saves over no unseen foreign body', () => {
    for (let seed = 1; seed <= 3000; seed++) {
      let rnd = seed;
      const pick = (n: number) => (rnd = (rnd * 48271) % 2147483647) % n;
      let tick = 0;
      let current = { body: 's', etag: 'e0', foreign: true };
      let state = run(server(current.body, current.etag));
      let editor = current.body;
      const seen = new Set([editor]);
      const renders: string[] = [];
      let request = null as { sent: Version; keepMine: boolean; result?: 'written' | 'refused' } | null;
      const log: string[] = [];
      // The store drops one trailing newline of what it is sent.
      const stored = (body: string) => body.replace(/\n$/, '');
      const text = (start: string) => start + '\n'.repeat(pick(4));
      const fail = (what: string) => expect.fail(`seed ${seed}: ${what}\n${log.join('\n')}`);
      const send = (action: HostAction, foreign = false) => {
        log.push(JSON.stringify(action));
        const prev = state;
        state = reduce(state, action) as HostState;
        if (state.draft === prev.draft || action.type === 'typed' || action.type === 'reload') return;
        // A draft not edited since the save takes over the stored form of it.
        if (action.type === 'saved' && prev.draft === action.sent.body && state.draft === stored(prev.draft)) return;
        if (!(foreign && prev.draft === prev.base.body)) fail(`typed text '${prev.draft}' replaced`);
      };
      const render = () => {
        editor = state.draft;
        seen.add(editor);
        renders.push(editor);
      };
      const type = (text: string) => {
        editor = text;
        seen.add(text);
        send(typed(text));
      };
      const save = (keepMine: boolean) => {
        request = { sent: v(state.draft, keepMine ? keepMineEtag(state) : state.base.etag), keepMine };
        send({ type: 'saving', sent: request.sent });
      };

      for (let step = 0; step < 60; step++) {
        switch (pick(11)) {
          case 0:
            type(text(`${editor}.${++tick}`));
            break;
          case 1:
            if (editor.includes('.')) type(editor.slice(0, editor.lastIndexOf('.')));
            break;
          case 2:
            current = { body: text(`f${++tick}`), etag: `e${tick}`, foreign: true };
            break;
          case 3:
            send(server(current.body, current.etag), current.foreign);
            break;
          case 4:
            if (editor !== state.draft) render();
            break;
          case 5:
            if (renders.length) send(shown(renders.shift() as string));
            break;
          case 6:
            if (!request && canSave(state) && state.draft !== state.base.body) save(false);
            break;
          case 7:
            if (request && !request.result) {
              if (request.sent.etag !== current.etag) request.result = 'refused';
              else {
                if (current.foreign && !request.keepMine && !seen.has(current.body)) fail(`saved over unseen '${current.body}'`);
                current = { body: stored(request.sent.body), etag: `e${++tick}`, foreign: false };
                request.result = 'written';
              }
            }
            break;
          case 8:
            if (!request) break;
            // The reply may get lost, also before the server has seen the request.
            if (pick(4) === 0 || !request.result) send({ type: 'failed' });
            else if (request.result === 'refused') send({ type: 'conflict' });
            else send({ type: 'saved', item: v(stored(request.sent.body), current.foreign ? `w${tick}` : current.etag), sent: request.sent });
            request = null;
            break;
          case 9:
            if (state.conflict) {
              send({ type: 'reload' });
              render();
            }
            break;
          case 10:
            if (!request && state.conflict) save(true);
            break;
        }
      }
    }
  });
});

describe('a version of this app\'s own write', () => {
  const dirty = () => reduce(reduce(null, { type: 'server', item: { body: 'a', etag: 'e1' }, rowEtag: 'e1' }), { type: 'typed', text: 'a mine' });

  it('is no conflict while it leaves the text alone, and the draft goes on from it', () => {
    const next = reduce(dirty(), { type: 'server', item: { body: 'a', etag: 'e2' }, rowEtag: 'e2', mine: true });
    expect(next).toMatchObject({ base: { body: 'a', etag: 'e2' }, draft: 'a mine', conflict: false });
  });

  it('keeps the conflict for a foreign version and for an own one that changed the text', () => {
    expect(reduce(dirty(), { type: 'server', item: { body: 'a', etag: 'e2' }, rowEtag: 'e2' })?.conflict).toBe(true);
    expect(reduce(dirty(), { type: 'server', item: { body: 'b', etag: 'e2' }, rowEtag: 'e2', mine: true })?.conflict).toBe(true);
  });
});
