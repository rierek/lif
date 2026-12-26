import { useSyncExternalStore } from 'react';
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

type Press = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/** A press of one letter, digit or sign while the switch is off: leave it alone. Ctrl with Alt is AltGr, which types a sign. */
export const singleKeyOff = ({ key, ctrlKey, metaKey, altKey }: Press): boolean =>
  key.length === 1 && key !== ' ' && !metaKey && (!ctrlKey || altKey) && !singleKeysOn();

// The cross of the terminal program: i up, k down, j left, l right.
const TWINS: Record<string, string> = { i: 'ArrowUp', k: 'ArrowDown', j: 'ArrowLeft', l: 'ArrowRight' };

/** The key a view moves by: an arrow also for its twin, where single keys are on and nothing is held. */
export const arrowKey = (event: Press): string =>
  event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !singleKeysOn() ? event.key : (TWINS[event.key] ?? event.key);
