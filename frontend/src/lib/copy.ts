import { useSyncExternalStore } from 'react';
import { reportLoadFailed } from '@/components/ui/load-failed';
import type { CopyId } from './interaction-core';

// The part of Copy that must be there at the press: a browser lets a page write the clipboard only inside the user's gesture, and
// Safari and Firefox lose it over an awaited request. So the clipboard gets a promise at once; everything else loads on first use.

type Flow = typeof import('@/routes/copy-flow');
let flow: Flow | undefined;
/** The root of the app, which shows what Copy shows once its code is there; it stays as long as the page. */
let listener: (() => void) | undefined;
const subscribe = (next: () => void) => {
  listener = next;
  return () => {};
};
export const useCopy = () => useSyncExternalStore(subscribe, () => flow);

/** The chord, the texts, the messages and the manual-copy dialog; the app fetches them after the first paint. */
export const loadCopy = () =>
  import('@/routes/copy-flow').then((loaded) => {
    flow = loaded;
    listener?.();
    return loaded;
  });

/**
 * Runs `run` with that code; `run` says whether the chord waits for its second key. While the code loads, a next letter belongs
 * to the chord: it is held back (`y u` must not run Undo) and pressed again once the chord waits. Other keys and keys with Mod
 * go through; `Escape`, a moved focus or a press of the pointer drop the waiting `y`, as they end the chord.
 */
export function withCopy(run: (flow: Flow) => unknown): void {
  if (flow) return void run(flow);
  let second: KeyboardEvent | undefined;
  let dropped = false;
  const hold = (event: KeyboardEvent) => {
    // `Escape` only cancels, as with a waiting chord: it closes nothing.
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      return drop();
    }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // A held `y` is not the second one.
    if (!event.repeat) second ??= event;
  };
  const release = () => {
    window.removeEventListener('keydown', hold, true);
    window.removeEventListener('focusin', drop, true);
    window.removeEventListener('pointerdown', drop, true);
  };
  const drop = () => {
    dropped = true;
    release();
  };
  window.addEventListener('keydown', hold, true);
  window.addEventListener('focusin', drop, true);
  window.addEventListener('pointerdown', drop, true);
  void loadCopy().then(
    (loaded) => {
      release();
      if (dropped) return;
      if (run(loaded) === true && second) (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', second));
    },
    (error) => {
      release();
      reportLoadFailed(error);
    }
  );
}

/**
 * Writes `text` to the clipboard; call it inside the gesture. It rejects when the text does, when the browser refuses and on an
 * address without a clipboard; the text is then offered to copy by hand.
 */
const write = (text: Promise<string>): Promise<void> => {
  const blob = text.then((value) => new Blob([value], { type: 'text/plain' }));
  // A browser that takes no write never reads it, and without a clipboard nothing does; `report` says how `text` ended.
  blob.catch(() => {});
  return navigator.clipboard?.write?.([new ClipboardItem({ 'text/plain': blob })]) ?? Promise.reject();
};

/** How many copies were asked for: only the last one writes and speaks. */
let asked = 0;

/** Copies the items in a format and says what happened. Call it from the event of the press. */
export function copyItems(ids: readonly string[], format: CopyId): void {
  const turn = ++asked;
  const superseded = () => turn !== asked;
  const loading = loadCopy();
  // A text that arrives after a newer press never reaches the clipboard.
  const text = loading.then((loaded) => loaded.copyText(ids, format)).then((value) => (superseded() ? Promise.reject() : value));
  const written = write(text);
  // `report` reads it; without its code nothing does.
  written.catch(() => {});
  void loading.then((loaded) => loaded.report(ids, format, text, written, superseded), reportLoadFailed);
}
