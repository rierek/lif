import { createContext } from 'react';

/** What the root of the app opens over any page. */
export interface AppOverlays {
  /** Show the legend and the keys. */
  openHelp: () => void;
  /** Load the code of the help dialog ahead of the press. */
  preloadHelp: () => void;
}

export const AppOverlaysContext = createContext<AppOverlays>({ openHelp: () => {}, preloadHelp: () => {} });
