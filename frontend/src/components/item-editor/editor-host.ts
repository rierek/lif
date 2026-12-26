// State of the body editor: `base` is the last known server version, draft the
// text of the editor. A server body reaches draft only while the draft is clean,
// so a live change never costs a typed character.

export type Version = { body: string; etag: string };

export type HostState = {
  base: Version;
  draft: string;
  /** A server version arrived while the draft was dirty, or a save was refused with CONFLICT. */
  conflict: boolean;
  deleted: boolean;
  /** A server body replaced draft and the editor has not shown it yet. */
  unseen: boolean;
  /** Bodies of own saves that may still come back as a `server` version. */
  own: string[];
};

export type HostAction =
  | { type: 'typed'; text: string }
  /** `item` is the loaded item, `rowEtag` the newest etag the live list knows for it, `mine` that a write of this app made it. */
  | { type: 'server'; item: Version; rowEtag: string; mine?: boolean }
  /** The editor shows `value`. */
  | { type: 'shown'; value: string }
  /** A save starts; `sent` as in `saved`. */
  | { type: 'saving'; sent: Version }
  /** `sent` is the body of the save and the etag it was sent against (`ifMatch`). */
  | { type: 'saved'; item: Version; sent: Version }
  /** The save was refused with CONFLICT: nothing was written. */
  | { type: 'conflict' }
  /** The save failed otherwise: the write may have landed. */
  | { type: 'failed' }
  | { type: 'reload' }
  | { type: 'deleted' }
  /** A deleted item exists again. */
  | { type: 'found' }
  /** Text typed over `base` before the page ended; `conflict` as it stood then. */
  | { type: 'restored'; base: Version; draft: string; conflict: boolean };

const GONE: HostState = { base: { body: '', etag: '' }, draft: '', conflict: false, deleted: true, unseen: false, own: [] };

// The editor works with LF only, so a CRLF body would never become clean again.
const lf = (v: Version): Version => ({ ...v, body: v.body.replace(/\r\n?/g, '\n') });

// The store drops one trailing newline of a body it is sent.
const isStored = (body: string, sent: string) => body === sent || body === sent.replace(/\n$/, '');

function receive(state: HostState, item: Version, mine = false): HostState {
  if (item.etag === state.base.etag) return state;
  // A write of this app that left the text alone (a status, a title): the draft goes on from the new version.
  if (mine && item.body === state.base.body) return { ...state, base: item };
  // The echo of an own save moves base only: draft may hold newer typing.
  if (state.own.some((sent) => isStored(item.body, sent))) return { ...state, base: item, conflict: false };
  // Any other version is newer than the own saves: they were overwritten or will be refused.
  const next = { ...state, base: item, own: [] };
  if (item.body === state.draft) return { ...next, conflict: false };
  if (state.draft === state.base.body) return { ...next, draft: item.body, conflict: false, unseen: true };
  return { ...next, conflict: true };
}

/** `null` until the item is loaded. */
export function reduce(state: HostState | null, action: HostAction): HostState | null {
  if (action.type === 'restored') {
    const restored: HostState = { base: action.base, draft: action.draft, conflict: action.conflict, deleted: false, unseen: false, own: [] };
    // The server's version may be here already: it meets the restored text as one that arrives.
    return state && !state.deleted ? receive(restored, state.base) : restored;
  }
  if (action.type === 'server') {
    if (action.item.etag !== action.rowEtag) return state;
    const item = lf(action.item);
    if (!state) return { base: item, draft: item.body, conflict: false, deleted: false, unseen: false, own: [] };
    // The item exists, also when the version is the one `base` already has.
    return receive(state.deleted ? { ...state, deleted: false } : state, item, action.mine);
  }
  if (action.type === 'deleted') return state ? { ...state, deleted: true } : GONE;
  if (!state) return state;
  switch (action.type) {
    case 'typed':
      // Text typed into an editor that does not show the new body yet is based on the old one.
      return { ...state, draft: action.text, conflict: state.conflict || state.unseen, unseen: false };
    case 'shown':
      return state.unseen && action.value === state.draft ? { ...state, unseen: false } : state;
    case 'saving':
      return { ...state, own: [...state.own, action.sent.body] };
    case 'failed':
      // The body stays in own: if the write landed, its echo is still to come.
      return state;
    case 'saved': {
      const { sent } = action;
      const item = lf(action.item);
      // This save and the ones before it are answered.
      const own = state.own.slice(state.own.lastIndexOf(sent.body) + 1);
      // Any other etag is a version newer than this save: keep it and its conflict.
      if (state.base.etag !== sent.etag && state.base.etag !== item.etag) return { ...state, own };
      // The server may store the body normalised: a draft not edited since the save takes it over.
      const draft = state.draft === sent.body ? item.body : state.draft;
      return { ...state, base: item, draft, conflict: false, own };
    }
    case 'conflict':
      return { ...state, conflict: true, own: state.own.slice(0, -1) };
    case 'reload':
      return { ...state, draft: state.base.body, conflict: false, unseen: false };
    case 'found':
      // Deleted before the first load: there is no version to show, so load again.
      if (!state.base.etag) return null;
      return state.deleted ? { ...state, deleted: false } : state;
  }
}

/** The `value` of the editor. */
export const editorValue = (s: HostState) => s.draft;

export const isDirty = (s: HostState) => s.draft !== s.base.body;

export const canSave = (s: HostState) => !s.conflict;

/** The `ifMatch` of Keep mine: the newest version this state knows. */
export const keepMineEtag = (s: HostState) => s.base.etag;
