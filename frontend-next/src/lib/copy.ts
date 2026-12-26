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

/** Keys that are held on their own; no chord ends with one. */
const HELD_KEYS = /^(Shift|Control|Alt|AltGraph|Meta|CapsLock)$/;

/**
 * Runs `run` with that code. While it loads, the next key belongs to the chord: it is held back (`y u` must not run Undo) and
 * pressed again once the chord waits for it. A moved focus or a press of the pointer ends that, as they end the chord.
 */
export function withCopy(run: (flow: Flow) => void): void {
  if (flow) return run(flow);
  let second: KeyboardEvent | undefined;
  const hold = (event: KeyboardEvent) => {
    if (HELD_KEYS.test(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // A held `y` is not the second one.
    if (!event.repeat) second ??= event;
  };
  const release = () => {
    window.removeEventListener('keydown', hold, true);
    window.removeEventListener('focusin', leave, true);
    window.removeEventListener('pointerdown', leave, true);
  };
  const leave = () => {
    second = undefined;
    release();
  };
  window.addEventListener('keydown', hold, true);
  window.addEventListener('focusin', leave, true);
  window.addEventListener('pointerdown', leave, true);
  void loadCopy().then(
    (loaded) => {
      release();
      run(loaded);
      if (second) (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', second));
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
