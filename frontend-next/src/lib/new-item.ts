import type { HistoryState } from '@tanstack/react-router';

/** What the form of a new item starts with beyond its URL (`new=1&parent=`): it travels in the history entry, so a reload keeps it. */
export interface NewItemStart {
  title?: string;
  type?: string;
  /** Started as "New child": the form is named so. */
  child?: boolean;
}

/** The open form: a start with values goes into it, after "Discard changes?" when something is typed. `null` without a form. */
export const openForm: { take: ((what: NewItemStart, parent?: string) => void) | null } = { take: null };

/** The ways to start the form, loaded with the first of them. */
export const startWays = () => import('@/lib/start-new-item');

/** The start of the form on this history entry. */
export const newItemStart = (state: HistoryState): NewItemStart => (state as { newItem?: NewItemStart }).newItem ?? {};
