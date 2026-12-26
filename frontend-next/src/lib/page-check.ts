import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { lostSignOut } from '@/lib/form-copy';

// After each socket start or failed start the page asks for its own root: 401 means signed out, a page that names other asset
// files means a new server version. No answer leaves everything as it is.

export type PageStatus = {
  signedOut: boolean;
  /** The files of the newer page the server serves, one string; `null` while it serves what the page holds. */
  newer: string | null;
};

let status: PageStatus = { signedOut: false, newer: null };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const usePageStatus = (): PageStatus => useSyncExternalStore(subscribe, () => status);

function set(next: Partial<PageStatus>) {
  if ((Object.keys(next) as (keyof PageStatus)[]).every((key) => status[key] === next[key])) return;
  status = { ...status, ...next };
  listeners.forEach((listener) => listener());
}

/** The script and style sheet files a page names, as written in it. */
const assets = (page: Document) => Array.from(page.querySelectorAll('script[src], link[rel="stylesheet"]'), (node) => node.getAttribute('src') ?? node.getAttribute('href')!);

/** Set when the page reloads because it is signed out; a good answer clears it. */
const RELOADED = 'lif.signed-out-reload';

/**
 * Reloads a signed-out page into the sign-in page, once: a page that comes back signed out again (a proxy that answers the check
 * and the page differently) does not reload a second time. `false`: it did not.
 */
export function reloadSignedOut(leaving?: () => void): boolean {
  try {
    if (sessionStorage.getItem(RELOADED) !== null) return false;
    sessionStorage.setItem(RELOADED, '1');
  } catch {
    // Without storage there is no brake; the reload still takes the items off the screen.
  }
  leaving?.();
  location.reload();
  return true;
}

const unmark = () => {
  try {
    sessionStorage.removeItem(RELOADED);
  } catch {
    // Nothing was stored then.
  }
};

/**
 * The browser brought the page back from its memory: it missed what happened meanwhile, and a mark left from its own reload says
 * nothing about now. A page that counts as signed out reloads at once, else it asks.
 */
export function pageBack(): void {
  unmark();
  if (status.signedOut && !hasUnsaved()) reloadSignedOut();
  else void checkPage();
}

/** A check without an answer ends here, so that the next one can run. */
const ASK_MS = 10_000;

async function ask(): Promise<void> {
  const neverArrived = lostSignOut();
  try {
    const answer = await fetch(document.baseURI, { cache: 'no-cache', signal: AbortSignal.timeout(ASK_MS) });
    if (answer.status === 401) return set({ signedOut: true });
    if (!answer.ok) return;
    unmark();
    neverArrived();
    const served = assets(new DOMParser().parseFromString(await answer.text(), 'text/html'));
    // The page holds more than it was served with (parts loaded since), never less, unless the server has other files.
    const held = new Set(assets(document));
    set({ signedOut: false, newer: served.every((file) => held.has(file)) ? null : served.join() });
  } catch {
    // The server did not answer.
  }
}

/** Whether the server answers for this page: without an answer a reload would show the browser's error page. A 401 is an answer: the reload shows the sign-in page. */
export const answers = () =>
  fetch(location.href, { method: 'HEAD', cache: 'no-store' }).then(
    (answer) => answer.ok || answer.status === 401,
    () => false
  );

let running = false;
let again = false;
export async function checkPage(): Promise<void> {
  if (running) return void (again = true);
  running = true;
  do {
    again = false;
    await ask();
  } while (again);
  running = false;
}

/** The forms that hold something to lose (`useHeldNavigation` and `useUnsaved` put each here while it is mounted). */
export const forms = new Set<RefObject<boolean>>();
/** Those of `forms` whose text has no copy: it is lost with a reload. */
const boxes = new Set<RefObject<boolean>>();
let discarded = false;
export const hasUnsaved = () => !discarded && Array.from(forms).some((form) => form.current);
export const hasBoxText = () => !discarded && Array.from(boxes).some((box) => box.current);
/** The person gave the typed text up: the reload that follows asks nothing more. */
export const discardUnsaved = () => void (discarded = true);

/**
 * For typed text outside the item forms, which no navigation asks about: while `holds`, a lost sign-in does not reload the page.
 * `copied`: the text has a copy (`lib/form-copy`) and comes back, so the page reloads once that is written.
 */
export function useUnsaved(holds: boolean, copied = false) {
  const holding = useRef(holds);
  holding.current = holds;
  useEffect(() => {
    forms.add(holding);
    if (!copied) boxes.add(holding);
    return () => {
      forms.delete(holding);
      boxes.delete(holding);
    };
  }, []);
}
