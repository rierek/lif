import { useSyncExternalStore } from 'react';
import type { BulkField } from '@/components/bulk/bulk-model';
import type { Row } from './live-store';

/** What the bulk bar adds to the checked rows once its code is there. */
export interface BulkWriter {
  /** Why nothing can be written now. */
  off: string | null;
  /** One write of the bar for all rows: the bar shows what it did and offers Undo. */
  write: (field: BulkField, value: string) => Promise<void>;
}

/** The checked rows of the list: what the command palette acts on for a selection. */
export interface BulkSelection extends BulkWriter {
  /** The checked rows the list shows, in its order; never empty. */
  rows: readonly Row[];
}

/** The rows are checked and the bar that writes them is not there: on its way, or its code did not load. */
const NO_BAR: BulkWriter = { off: 'The tools for checked rows are not loaded.', write: async () => {} };

let rows: readonly Row[] = [];
let bar = NO_BAR;
let current: BulkSelection | null = null;
const listeners = new Set<() => void>();
const update = () => {
  current = rows.length > 0 ? { rows, ...bar } : null;
  for (const listener of listeners) listener();
};

/** The items page says which rows are checked, at once. Returns the function that takes it back. */
export function shareChecked(checked: readonly Row[]): () => void {
  rows = checked;
  update();
  return () => {
    rows = [];
    update();
  };
}

/** The bulk bar says how they are written. Returns the function that takes it back. */
export function shareBar(writer: BulkWriter): () => void {
  bar = writer;
  update();
  return () => {
    bar = NO_BAR;
    update();
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const readSelection = () => current;

export const useSelection = () => useSyncExternalStore(subscribe, readSelection);
