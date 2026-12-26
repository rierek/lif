import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Version } from '@/components/item-editor/editor-host';
import type { ItemPatch } from '@/lib/live-store';
import type { NewItemStart } from '@/lib/new-item';

// A copy of the unsaved text of a form, taken when the page hides: a phone may end a page in the background, and a reload of the
// tab loses what a form holds. One copy per server path and item; the form of a new item has the id `NEW`.

/** Where the copies live. `localStorage` would also need a time limit and a removal at sign-out. */
const PLACE = 'sessionStorage';

export const NEW = 'new';

/** The unsaved part of the edit form of an item. */
export interface ItemCopy {
  /** The title of the item, for the notice after it is gone. */
  title: string;
  /** The version the change of the fields is based on. */
  baseEtag: string;
  patch: ItemPatch;
  /** The description, when it was changed, with the version it was typed over. */
  text: { base: Version; draft: string } | null;
  newParent: { title: string; type: string } | null;
  /** The extra keys added to the form. */
  added: readonly string[];
}

/** The unsaved form of a new item. */
export interface NewCopy {
  patch: ItemPatch;
  prefix: string;
  added: readonly string[];
  /** The `parent` of the address and the start: the form opens with them again. */
  parent: string | undefined;
  start: NewItemStart;
  /** A create ran when the page ended: it may have written the item. */
  sending: boolean;
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The ids whose form is open (or is about to): their copy is no news. */
const held = new Set<string>();
/** The person gave the text up and the page reloads: nothing more is kept. */
let off = false;

const prefix = () => `lif.form:${new URL(document.baseURI).pathname}:`;

// Storage may be blocked (every access throws) or full: the form then works without a copy.

export function readCopy<T extends ItemCopy | NewCopy>(id: string): T | undefined {
  try {
    const stored = window[PLACE].getItem(prefix() + id);
    return stored === null ? undefined : (JSON.parse(stored) as T);
  } catch {
    return undefined;
  }
}

export function removeCopy(id: string): void {
  try {
    window[PLACE].removeItem(prefix() + id);
  } catch {
    // Nothing is stored then.
  }
  notify();
}

export function writeCopy(id: string, copy: ItemCopy | NewCopy): void {
  if (off) return;
  try {
    window[PLACE].setItem(prefix() + id, JSON.stringify(copy));
    notify();
  } catch {
    // Full: an older copy would bring back older text.
    removeCopy(id);
  }
}

/** The first copy no form is open for. */
function waiting(): string | null {
  try {
    const start = prefix();
    const storage = window[PLACE];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)!;
      if (key.startsWith(start) && !held.has(key.slice(start.length))) return key.slice(start.length);
    }
  } catch {
    // No storage, no copy.
  }
  return null;
}
export const useWaitingCopy = (): string | null => useSyncExternalStore(subscribe, waiting);

let fresh = true;
/** Once per page load: whether the form of `id` is to open again, because the page ended with it. */
export function reopens(id: string | null): boolean {
  if (!fresh) return false;
  fresh = false;
  if (id === null || !readCopy(id)) return false;
  held.add(id);
  return true;
}

/** "Discard your text and reload": the open forms keep no copy of it. */
export function dropOpenCopies(): void {
  off = true;
  held.forEach(removeCopy);
}

/**
 * The copy of one form. While it is `open`, a page that hides keeps what `take` answers, if the form is `dirty`. A form that is
 * clean again (saved, set back) drops its copy; `drop` is for the ways out that end it at once. A form only ever drops a copy it
 * has read or written itself.
 */
export function useFormCopy<T extends ItemCopy | NewCopy>(id: string, open: boolean, dirty: boolean, take: () => T) {
  const latest = useRef({ dirty, take });
  latest.current = { dirty, take };
  const owned = useRef(new Set<string>());
  const drop = () => {
    if (owned.current.delete(id)) removeCopy(id);
  };
  useEffect(() => {
    if (!open) return;
    held.add(id);
    notify();
    const keep = () => {
      if (!latest.current.dirty) return;
      writeCopy(id, latest.current.take());
      owned.current.add(id);
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') keep();
    };
    document.addEventListener('visibilitychange', hidden);
    addEventListener('pagehide', keep);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      removeEventListener('pagehide', keep);
      held.delete(id);
      notify();
    };
  }, [id, open]);
  const changed = useRef<string | null>(null);
  useEffect(() => {
    if (dirty) changed.current = id;
    else if (changed.current === id) {
      changed.current = null;
      drop();
    }
  }, [id, dirty]); // eslint-disable-line react-hooks/exhaustive-deps -- `drop` is of this id
  return {
    /** The stored copy, which is this form's from now on. */
    read(): T | undefined {
      const copy = readCopy<T>(id);
      if (copy) owned.current.add(id);
      return copy;
    },
    drop
  };
}
