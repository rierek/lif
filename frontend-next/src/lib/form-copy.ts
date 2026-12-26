import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Version } from '@/components/item-editor/editor-host';
import type { ItemPatch } from '@/lib/live-store';
import type { NewItemStart } from '@/lib/new-item';

// A copy of the unsaved text of a form, taken when the page hides: a phone may end a page in the background, and a reload of the
// tab loses what a form holds. One copy per server path and item; the form of a new item has the id `NEW`.

/** Where the copies live. `localStorage` would also need a time limit and a removal at sign-out. */
const PLACE = 'sessionStorage';

/** The id of the form of a new item: one per parent. */
export const newId = (parent: string | undefined) => `new:${parent ?? ''}`;
export const isNew = (id: string) => id.startsWith('new:');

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
  /** The title of a new parent whose create got no answer, or had none yet when the page ended: it may exist. */
  mayExist: string | null;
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
  /** A create was sent and not answered, so it may have written the item: its title, and the ids that had that title before. */
  sent?: { title: string; before: readonly string[] };
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The ids whose form is open (or is about to): their copy is no news. */
const held = new Set<string>();
/** The writers of the open forms; `false`: the text could not be stored. */
const keepers = new Set<() => boolean>();
/** The person signed out: nothing more is kept. */
let off = false;

/** Every key of a copy starts so; the number is the version of the shape. */
const ALL = 'lif.form:';
const VERSIONED = `${ALL}1:`;
const prefix = () => `${VERSIONED}${new URL(document.baseURI).pathname}:`;

// Storage may be blocked (every access throws) or full: the form then works without a copy.

/** `undefined` also for a stored value this version cannot read; it is removed. */
export function readCopy<T extends ItemCopy | NewCopy>(id: string): T | undefined {
  try {
    const stored = window[PLACE].getItem(prefix() + id);
    if (stored === null) return undefined;
    try {
      const copy = JSON.parse(stored) as T;
      if (typeof copy?.patch === 'object' && Array.isArray(copy.added)) return copy;
    } catch {
      // Not JSON.
    }
    window[PLACE].removeItem(prefix() + id);
  } catch {
    // No storage, no copy.
  }
  return undefined;
}

export function removeCopy(id: string): void {
  try {
    window[PLACE].removeItem(prefix() + id);
  } catch {
    // Nothing is stored then.
  }
  notify();
}

/** `false`: the copy is not stored. */
export function writeCopy(id: string, copy: ItemCopy | NewCopy): boolean {
  if (off) return false;
  try {
    window[PLACE].setItem(prefix() + id, JSON.stringify(copy));
    notify();
    return true;
  } catch {
    // Full: an older copy would bring back older text.
    removeCopy(id);
    return false;
  }
}

/** Writes the copy of every open form with changes. `false`: one of them could not be stored. */
export const keepCopies = (): boolean => Array.from(keepers, (keep) => keep()).every(Boolean);

const keys = () => Array.from({ length: window[PLACE].length }, (_, i) => window[PLACE].key(i)!).filter((key) => key.startsWith(ALL));

/** The person signed out: every copy goes, and the page that leaves writes none. */
export function clearCopies(): void {
  off = true;
  try {
    for (const key of keys()) window[PLACE].removeItem(key);
  } catch {
    // Nothing is stored then.
  }
}

/** The copies no form is open for. */
function waiting(): string[] {
  try {
    const start = prefix();
    const ids: string[] = [];
    for (const key of keys()) {
      if (!key.startsWith(VERSIONED)) window[PLACE].removeItem(key);
      else if (key.startsWith(start)) {
        const id = key.slice(start.length);
        if (!held.has(id) && readCopy(id)) ids.push(id);
      }
    }
    return ids;
  } catch {
    return [];
  }
}
export const useWaitingCopy = (): string | null => useSyncExternalStore(subscribe, () => waiting()[0] ?? null);
export const useWaitingCount = (): number => useSyncExternalStore(subscribe, () => waiting().length);

let fresh = true;
/** Once per page load: whether the form of `id` is to open again, because the page ended with it. */
export function reopens(id: string | null): boolean {
  if (!fresh) return false;
  fresh = false;
  if (id === null || !readCopy(id)) return false;
  held.add(id);
  return true;
}

/**
 * The copy of one form. While it is `open`, a page that hides keeps what `take` answers, if the form is `dirty`. A form that is
 * clean again (saved, set back) drops its copy; `drop` is for the ways out that end it at once.
 */
export function useFormCopy<T extends ItemCopy | NewCopy>(id: string, open: boolean, dirty: boolean, take: () => T) {
  const latest = useRef({ dirty, take });
  latest.current = { dirty, take };
  const drop = () => removeCopy(id);
  useEffect(() => {
    if (!open) return;
    held.add(id);
    notify();
    const keep = () => !latest.current.dirty || writeCopy(id, latest.current.take());
    const hidden = () => {
      if (document.visibilityState === 'hidden') keep();
    };
    keepers.add(keep);
    document.addEventListener('visibilitychange', hidden);
    addEventListener('pagehide', keep);
    return () => {
      keepers.delete(keep);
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
      removeCopy(id);
    }
  }, [id, dirty]);
  return { drop };
}
