import { useSyncExternalStore, type RefObject } from 'react';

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

async function ask(): Promise<void> {
  try {
    const answer = await fetch(document.baseURI, { cache: 'no-cache' });
    if (answer.status === 401) return set({ signedOut: true });
    if (!answer.ok) return;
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

/** The forms that hold something to lose (`useHeldNavigation` puts each here while it is mounted). */
export const forms = new Set<RefObject<boolean>>();
export const hasUnsaved = () => Array.from(forms).some((form) => form.current);
