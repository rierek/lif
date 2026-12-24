import { useSyncExternalStore } from 'react';
import type { BulkField } from '@/components/bulk/bulk-model';
import type { Row } from './live-store';

/** The checked rows of the list, as the bulk bar holds them: what the command palette acts on for a selection. */
export interface BulkSelection {
  /** The checked rows the list shows, in its order; never empty. */
  rows: readonly Row[];
  /** Why nothing can be written now. */
  off: string | null;
  /** One write of the bar for all rows: the bar shows what it did and offers Undo. */
  write: (field: BulkField, value: string) => Promise<void>;
}

let current: BulkSelection | null = null;
const listeners = new Set<() => void>();
const set = (next: BulkSelection | null) => {
  current = next;
  for (const listener of listeners) listener();
};

/** The bulk bar says what is checked. Returns the function that takes it back. */
export function shareSelection(selection: BulkSelection): () => void {
  set(selection);
  return () => set(null);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const readSelection = () => current;

export const useSelection = () => useSyncExternalStore(subscribe, readSelection);
