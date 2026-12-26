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
  /** The description, when it was changed, with the version it was typed over and whether it met a newer one. */
  text: { base: Version; draft: string; conflict: boolean } | null;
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

/**
 * Every key of a copy starts so. The number is the version of the shape, and copies of another number are removed unread: whoever
 * raises it migrates the old copies, or makes Reload ask before it goes.
 */
const ALL = 'lif.form:';
const VERSIONED = `${ALL}1:`;

/** The project's name is part of every key: two projects can use one port one after the other. Without it nothing is read or written. */
let project: string | undefined;
export const currentProject = (): string | undefined => project;
export function setProject(name: string): void {
  project = name;
  notify();
}
export const useProjectName = (): string | undefined => useSyncExternalStore(subscribe, currentProject);
const prefix = () => `${VERSIONED}${new URL(document.baseURI).pathname}:${encodeURIComponent(project!)}:`;

type Unknown = Record<string, unknown>;
const isObject = (value: unknown): value is Unknown => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown) => typeof value === 'string';
const isTexts = (value: unknown) => Array.isArray(value) && value.every(isText);
/** Every value of a patch is a text, `null`, a list of texts or a list of extra keys with their texts. */
const isPatch = (value: unknown) =>
  isObject(value) && Object.values(value).every((entry) => entry === null || isText(entry) || isTexts(entry) || (Array.isArray(entry) && entry.every((extra) => isObject(extra) && isText(extra.key) && isText(extra.value))));

/** Whether `copy` has the whole shape of the copy of `id`: a form takes its values as they are. */
function isCopy(id: string, copy: unknown): boolean {
  if (!isObject(copy) || !isPatch(copy.patch) || !isTexts(copy.added)) return false;
  if (isNew(id)) {
    const { prefix, parent, start, sent } = copy;
    return isText(prefix) && (parent === undefined || isText(parent)) && isObject(start) && (sent === undefined || (isObject(sent) && isText(sent.title) && isTexts(sent.before)));
  }
  const { title, baseEtag, text, newParent, mayExist } = copy;
  return (
    isText(title) &&
    isText(baseEtag) &&
    (text === null || (isObject(text) && isText(text.draft) && typeof text.conflict === 'boolean' && isObject(text.base) && isText(text.base.body) && isText(text.base.etag))) &&
    (newParent === null || (isObject(newParent) && isText(newParent.title) && isText(newParent.type))) &&
    (mayExist === null || isText(mayExist))
  );
}

// Storage may be blocked (every access throws) or full: the form then works without a copy.

/** `undefined` also for a stored value this version cannot read; it is removed. */
export function readCopy<T extends ItemCopy | NewCopy>(id: string): T | undefined {
  if (project === undefined) return undefined;
  try {
    const stored = window[PLACE].getItem(prefix() + id);
    if (stored === null) return undefined;
    try {
      const copy: unknown = JSON.parse(stored);
      if (isCopy(id, copy)) return copy as T;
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
  // After "Sign out" there is nothing to keep.
  if (off) return true;
  if (project === undefined) return false;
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

function wipe(): void {
  off = true;
  try {
    for (const key of keys()) window[PLACE].removeItem(key);
  } catch {
    // Nothing is stored then.
  }
}
// The other tabs of this browser hold copies of their own.
const tabs = typeof window !== 'undefined' && 'BroadcastChannel' in window ? new BroadcastChannel('lif.form') : null;
if (tabs) tabs.onmessage = wipe;

/** The person signed out: every copy goes, in every tab, and no more are written. */
export function clearCopies(): void {
  wipe();
  tabs?.postMessage(null);
}

/** The copies no form is open for. */
function waiting(): string[] {
  if (project === undefined) return [];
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
