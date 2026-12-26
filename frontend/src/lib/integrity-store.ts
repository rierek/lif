// The integrity report the app has seen last: the count beside "Problems" and the Problems page read the same one. The feed that
// fills it (`integrity-feed`) loads after the first paint; this holds no document and no connection, so it may be in the first load.
import { useSyncExternalStore } from 'react';
import type { IntegrityReportFragment } from '@/graphql/views/generated';

export interface IntegrityState {
  report?: IntegrityReportFragment;
  /** Why the last check did not run; the report before it stays. */
  error?: string;
}

let state: IntegrityState = {};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setIntegrity(next: IntegrityState): void {
  state = next.error === undefined ? next : { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export const useIntegrity = () => useSyncExternalStore(subscribe, () => state);

/** The report alone, for the count beside "Problems": the same object the page words its head from; none before the first one. */
export const useReport = () => useSyncExternalStore(subscribe, () => state.report);
