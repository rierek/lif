import { useSyncExternalStore } from 'react';
import { storedChoice } from './stored-choice';

/** The key of the stored choice in the browser's local storage. */
export const COLOURED_TYPE_ICONS_KEY = 'lif.coloured-type-icons';

const choice = storedChoice(COLOURED_TYPE_ICONS_KEY, ['on', 'off']);

/** Store the choice (per browser) and tell every TypeGlyph at once. */
export function setColouredTypeIcons(coloured: boolean): void {
  choice.write(coloured ? 'on' : 'off');
}

/** Whether type icons show the colour of their type (default) or the text colour; the choice follows this tab and other tabs. */
export function useColouredTypeIcons(): boolean {
  return useSyncExternalStore(choice.subscribe, () => choice.read() !== 'off', () => true);
}
