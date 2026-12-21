import { Focus, Trash2 } from 'lucide-react';
import type { Glyph } from './glyphs';

/** One action on an item: what the item menu and the row actions of the table offer. */
export interface ItemAction {
  id: string;
  label: string;
  glyph: Glyph;
  /** `danger` for a destructive action (Delete). */
  appearance?: 'danger';
  run: () => void;
}

/** What a host can do with an item. A host passes the verbs it has; an action is offered only for a verb that is there. */
export interface ItemActionVerbs {
  /** Set the list scope to the item. Pass it only when the item can scope the list (it has children). */
  scope?: (id: string) => void;
  /** Ask to delete the item: the host opens the delete dialog. */
  remove?: (id: string) => void;
}

/**
 * The actions of one item, in menu order: "Scope to this item", then Delete, the destructive one, last. Complete and Scrap
 * (owner pick, beans-o0w9) come before Delete with their dialogs.
 */
export function itemActions(id: string, { scope, remove }: ItemActionVerbs): ItemAction[] {
  return [
    ...(scope ? [{ id: 'scope', label: 'Scope to this item', glyph: Focus, run: () => scope(id) }] : []),
    ...(remove ? [{ id: 'delete', label: 'Delete', glyph: Trash2, appearance: 'danger' as const, run: () => remove(id) }] : [])
  ];
}
