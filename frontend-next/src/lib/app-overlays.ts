import { createContext } from 'react';

/** What the root of the app opens over any page. */
export interface AppOverlays {
  /** Show the legend and the keys. */
  openHelp: () => void;
  /** Load the code of the help dialog ahead of the press. */
  preloadHelp: () => void;
  /** Open the command palette at its step "Move to parent" for `id`; the focus returns to `opener`. */
  moveToParent: (id: string, opener: HTMLElement | null) => void;
  /** Open the command palette at its step "Set status" for `id`; the focus returns to `opener`. */
  setStatus: (id: string, opener: HTMLElement | null) => void;
}

export const AppOverlaysContext = createContext<AppOverlays>({ openHelp: () => {}, preloadHelp: () => {}, moveToParent: () => {}, setStatus: () => {} });
