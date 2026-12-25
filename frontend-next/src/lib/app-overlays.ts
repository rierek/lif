import { createContext } from 'react';

/** The steps of one item that the palette opens at. */
export type PaletteStep = 'status' | 'type' | 'priority' | 'parent';

/** What the root of the app opens over any page. */
export interface AppOverlays {
  /** Show the legend and the keys. */
  openHelp: () => void;
  /** Load the code of the help dialog ahead of the press. */
  preloadHelp: () => void;
  /**
   * Open the command palette at a step of item `id` (a menu entry or a finding asked for it); the focus returns to `opener`.
   * `noUndo`: the value it leaves is one the server refuses to write back, so no Undo is offered.
   */
  openStep: (step: PaletteStep, opener: HTMLElement | null, id: string, noUndo?: boolean) => void;
}

export const AppOverlaysContext = createContext<AppOverlays>({ openHelp: () => {}, preloadHelp: () => {}, openStep: () => {} });
