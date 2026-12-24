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
};

export type HostAction =
  | { type: 'typed'; text: string }
  /** `item` is the loaded item, `rowEtag` the newest etag the live list knows for it. */
  | { type: 'server'; item: Version; rowEtag: string }
  /** The editor shows the current draft. */
  | { type: 'shown' }
  /** `sent` is the body of the save and the etag it was sent against (`ifMatch`). */
  | { type: 'saved'; item: Version; sent: Version }
  | { type: 'conflict' }
  | { type: 'reload' }
  | { type: 'deleted' }
  /** A deleted item exists again. */
  | { type: 'found' };

const GONE: HostState = { base: { body: '', etag: '' }, draft: '', conflict: false, deleted: true, unseen: false };

function receive(state: HostState, item: Version): HostState {
  if (item.etag === state.base.etag) return state;
  if (item.body === state.draft) return { ...state, base: item, conflict: false };
  if (state.draft === state.base.body) return { ...state, base: item, draft: item.body, conflict: false, unseen: true };
  return { ...state, base: item, conflict: true };
}

/** `null` until the item is loaded. */
export function reduce(state: HostState | null, action: HostAction): HostState | null {
  if (action.type === 'server') {
    const { item } = action;
    if (item.etag !== action.rowEtag) return state;
    if (!state) return { base: item, draft: item.body, conflict: false, deleted: false, unseen: false };
    // The item exists, also when the version is the one `base` already has.
    return receive(state.deleted ? { ...state, deleted: false } : state, item);
  }
  if (action.type === 'deleted') return state ? { ...state, deleted: true } : GONE;
  if (!state) return state;
  switch (action.type) {
    case 'typed':
      // Text typed into an editor that does not show the new body yet is based on the old one.
      return { ...state, draft: action.text, conflict: state.conflict || state.unseen, unseen: false };
    case 'shown':
      return state.unseen ? { ...state, unseen: false } : state;
    case 'saved': {
      const { item, sent } = action;
      // Any other etag is a version newer than this save: keep it and its conflict.
      if (state.base.etag !== sent.etag && state.base.etag !== item.etag) return state;
      // The server may store the body normalised: a draft not edited since the save takes it over.
      const draft = state.draft === sent.body ? item.body : state.draft;
      return { ...state, base: item, draft, conflict: false };
    }
    case 'conflict':
      return { ...state, conflict: true };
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
