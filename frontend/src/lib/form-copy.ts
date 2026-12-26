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

/** The id of the copy of the Complete or Scrap dialog of an item. */
export const closeId = (kind: 'complete' | 'scrap', item: string) => `${kind}:${item}`;
/** The dialog and the item of the copy `id`; `undefined` for the copy of a form. */
export function closeOf(id: string): { kind: 'complete' | 'scrap'; item: string } | undefined {
  const [, kind, item] = /^(complete|scrap):(.+)$/.exec(id) ?? [];
  return item === undefined ? undefined : { kind: kind as 'complete' | 'scrap', item };
}

/** The unsent text of the Complete or Scrap dialog. */
export interface CloseCopy {
  /** The title of the item, for the notice after it is gone. */
  title: string;
  /** The version of the item as the dialog opened: the write is based on it. */
  baseEtag: string;
  summary: string;
  commit: string;
  reason: string;
}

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
/**
 * Every key of a copy starts so. The number is the version of the shape, and copies of another number are removed unread: whoever
 * raises it migrates the old copies, or makes Reload ask before it goes.
 */
const ALL = 'lif.form:';
const VERSIONED = `${ALL}1:`;

const path = () => new URL(document.baseURI).pathname;
const prefix = () => `${VERSIONED}${path()}:`;

/** What a stored copy carries beside what its form holds. */
type Origin = {
  /** The name of the project, if it was known: a copy of another project at this address is not shown. */
  project?: string;
  /** When the page that wrote it was loaded: a sign-out after that takes the copy. */
  page: number;
};

/** The project's name, once the server said it; nothing waits for it. */
let project: string | undefined;
export function setProject(name: string): void {
  project = name;
  notify();
}

/** When this device was last signed out of this lif, in `localStorage`, which every tab reads, also one that slept meanwhile. */
const signedOut = () => `${ALL}signed-out:${path()}`;
/** Whether this device was signed out after the page of that load time was loaded. Without storage nobody knows. */
function outdated(page: number): boolean {
  try {
    return page < Number(window.localStorage.getItem(signedOut()));
  } catch {
    return false;
  }
}

/** Whether "Sign out" happened since this page was loaded: it may be a page the browser kept in memory, which heard nothing of it. */
export const signedOutSinceLoad = (): boolean => outdated(performance.timeOrigin);

type Unknown = Record<string, unknown>;
const isObject = (value: unknown): value is Unknown => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown) => typeof value === 'string';
const isTexts = (value: unknown) => Array.isArray(value) && value.every(isText);
/** Every value of a patch is a text, `null`, a list of texts or a list of extra keys with their texts. */
const isPatch = (value: unknown) =>
  isObject(value) && Object.values(value).every((entry) => entry === null || isText(entry) || isTexts(entry) || (Array.isArray(entry) && entry.every((extra) => isObject(extra) && isText(extra.key) && isText(extra.value))));

/** Whether `copy` has the whole shape of the copy of `id`: a form takes its values as they are. */
function isCopy(id: string, copy: unknown): boolean {
  if (!isObject(copy) || typeof copy.page !== 'number' || (copy.project !== undefined && !isText(copy.project))) return false;
  if (closeOf(id)) return [copy.title, copy.baseEtag, copy.summary, copy.commit, copy.reason].every(isText);
  if (!isPatch(copy.patch) || !isTexts(copy.added)) return false;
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

/**
 * `undefined` also for a copy of another project, and for a stored value this version cannot read or that a sign-out took: those
 * two are removed.
 */
export function readCopy<T extends ItemCopy | NewCopy | CloseCopy>(id: string): T | undefined {
  try {
    const stored = window[PLACE].getItem(prefix() + id);
    if (stored === null) return undefined;
    try {
      const copy: unknown = JSON.parse(stored);
      if (isCopy(id, copy)) {
        const origin = copy as T & Origin;
        if (!outdated(origin.page)) return origin.project && project && origin.project !== project ? undefined : origin;
      }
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
export function writeCopy(id: string, copy: ItemCopy | NewCopy | CloseCopy): boolean {
  // A page that was there before the sign-out keeps nothing: the copy would be taken at the next read.
  if (outdated(performance.timeOrigin)) return false;
  try {
    const origin: Origin = { project, page: performance.timeOrigin };
    window[PLACE].setItem(prefix() + id, JSON.stringify({ ...copy, ...origin }));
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

/** Whether this tab holds a copy that would be offered. */
export function holdsCopy(): boolean {
  try {
    return keys().some((key) => key.startsWith(prefix()) && readCopy(key.slice(prefix().length)) !== undefined);
  } catch {
    return false;
  }
}

/** Removes the copies this tab holds of this lif. */
export function dropTabCopies(): void {
  try {
    for (const key of keys()) if (key.startsWith(prefix())) window[PLACE].removeItem(key);
  } catch {
    // Nothing is stored then.
  }
}

/** "Sign out" of this tab that the server has not refused: on its way, or ended without its word (`lost`). */
let asked: { lost?: boolean } | undefined;
export const askSignOut = (on: boolean): void => void (asked = on ? {} : undefined);
/** The "Sign out" that is on its way ended without the server's word: it may have signed this device out. */
export const signOutLost = (): void => {
  if (asked) asked.lost = true;
};
/**
 * To be taken before the server is asked who this is. The answer of a signed-in device calls what it returns: a "Sign out" that
 * was lost by then never arrived. One that is still on its way, or was asked for since, stays.
 */
export function lostSignOut(): () => void {
  const mine = asked?.lost ? asked : undefined;
  return () => {
    if (asked === mine) asked = undefined;
  };
}
/**
 * This page finds itself signed out. The server closes its sockets before it answers "Sign out", so that answer may never be
 * read: if the server has not refused the request, the sign-out is marked now.
 */
export const foundSignedOut = (): void => {
  if (asked) markSignedOut();
};

/** The person signed this device out: every copy goes, in every tab. */
export function markSignedOut(): void {
  try {
    window.localStorage.setItem(signedOut(), String(Date.now()));
  } catch {
    // Without storage the other tabs keep theirs.
  }
  dropTabCopies();
}

/** Calls `leave` when another tab signed this device out; returns the stop. */
export function onSignedOut(leave: () => void): () => void {
  const heard = (event: StorageEvent) => {
    if (event.key === signedOut()) leave();
  };
  addEventListener('storage', heard);
  return () => removeEventListener('storage', heard);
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
/**
 * Once per page load: what is to open again, because the page ended with it. A Complete or Scrap dialog of an item `listed` holds
 * stood over everything else; else the form of `id`.
 */
export function reopens(id: string | null, listed: (item: string) => boolean): string | undefined {
  if (!fresh) return undefined;
  fresh = false;
  const found = waiting().find((copy) => listed(closeOf(copy)?.item ?? '')) ?? (id !== null && readCopy(id) ? id : undefined);
  if (found !== undefined) held.add(found);
  return found;
}

/** The form or dialog that `reopens` named is not opening after all: its copy is news again. */
export function release(id: string): void {
  held.delete(id);
  notify();
}

/**
 * The copy of one form. While it is `open`, a page that hides keeps what `take` answers, if the form is `dirty`. A form that is
 * clean again (saved, set back) drops its copy; `drop` is for the ways out that end it at once.
 */
export function useFormCopy<T extends ItemCopy | NewCopy | CloseCopy>(id: string, open: boolean, dirty: boolean, take: () => T) {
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
