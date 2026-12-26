import { createContext } from 'react';

/** The steps of one item that the palette opens at. */
export type PaletteStep = 'status' | 'type' | 'priority' | 'parent' | 'tags';

/**
 * A step opened for a finding of the Problems page, which moves the focus itself. `undone` runs after an Undo; without it the step
 * offers none, as the server refuses to write the old value back.
 */
export interface FindingStep {
  undone?: () => void;
}

/** What the root of the app opens over any page. */
export interface AppOverlays {
  /** Show the legend and the keys. */
  openHelp: () => void;
  /** Load the code of the help dialog ahead of the press. */
  preloadHelp: () => void;
  /**
   * Open the command palette at a step of item `id`, without one of what `opener` acts on (the checked rows); a menu entry or a
   * finding asked for it. The focus returns to `opener`.
   */
  openStep: (step: PaletteStep, opener: HTMLElement | null, id?: string, finding?: FindingStep) => void;
}

export const AppOverlaysContext = createContext<AppOverlays>({ openHelp: () => {}, preloadHelp: () => {}, openStep: () => {} });
