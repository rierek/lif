import { useSyncExternalStore } from 'react';
import { letterOf } from '@/components/command-palette/shortcut-register';
import { storedChoice } from './stored-choice';

/**
 * The switch "Single-key shortcuts" (WCAG 2.1.4): off, no letter, digit or sign acts alone and no hint shows one. Every listener of
 * such a key asks `singleKeyOff`; the movement twins of the arrows come from `arrowKey`. A hint hides by the attribute on `<html>`
 * (`data-single-keys-off`, `index.css`) where it carries `data-single-key`; a hint inside a name or tooltip reads `useSingleKeys`.
 */
const choice = storedChoice('lif.single-keys', ['on', 'off']);

export const singleKeysOn = (): boolean => choice.read() !== 'off';

const mark = () => document.documentElement.toggleAttribute('data-single-keys-off', !singleKeysOn());
if (typeof document !== 'undefined') {
  mark();
  choice.subscribe(mark);
}

/** Store the choice (per browser) and tell every part at once. */
export function setSingleKeys(on: boolean): void {
  choice.write(on ? 'on' : 'off');
}

export function useSingleKeys(): boolean {
  return useSyncExternalStore(choice.subscribe, singleKeysOn, () => true);
}

type Press = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

let waiting = false;
const acting = () => !waiting && singleKeysOn();

/** No single key acts until `done` says so, at the latest after three seconds: a form that a key asked for is on its way. */
export function holdSingleKeys(done: () => boolean, frames = 180): void {
  waiting = true;
  requestAnimationFrame(() => (done() || frames <= 0 ? (waiting = false) : holdSingleKeys(done, frames - 1)));
}

/** A press of one letter, digit or sign that must not act now (the switch is off, or a form is on its way): leave it alone. Ctrl with Alt is AltGr, which types a sign. */
export const singleKeyOff = ({ key, ctrlKey, metaKey, altKey }: Press): boolean =>
  key.length === 1 && key !== ' ' && !metaKey && (!ctrlKey || altKey) && !acting();

// The cross of the terminal program: i up, k down, j left, l right.
const TWINS: Record<string, string> = { i: 'ArrowUp', k: 'ArrowDown', j: 'ArrowLeft', l: 'ArrowRight' };

/** The key a view moves by: an arrow also for its twin, where single keys act and no modifier is down; on a layout without Latin letters by the place of the key, as every shortcut. */
export const arrowKey = (event: Press): string =>
  event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !acting() ? event.key : (TWINS[letterOf(event)] ?? event.key);
