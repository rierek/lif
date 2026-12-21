import { Focus, Trash2 } from 'lucide-react';
import { WRITES_OFF, type ConnectionState } from './connection';
import type { Glyph } from './glyphs';

/** One action on an item: what the item menu and the row actions of the table offer. */
export interface ItemAction {
  id: string;
  label: string;
  glyph: Glyph;
  /** `danger` for a destructive action (Delete). */
  appearance?: 'danger';
  /** Why the action is off (a stale or refused connection); it is the tooltip, and the entry does nothing. */
  disabled?: string;
  /** `trigger` is the button that opened the menu: a dialog the action opens gives the focus back to it. */
  run: (trigger: HTMLElement | null) => void;
}

/** What a host can do with an item. A host passes the verbs it has; an action is offered only for a verb that is there. */
export interface ItemActionVerbs {
  /** Set the list scope to the item. Pass it only when the item can scope the list (it has children). */
  scope?: (id: string) => void;
  /** Ask to delete the item: the host opens the delete dialog; `trigger` is the menu button. */
  remove?: (id: string, trigger: HTMLElement | null) => void;
  /** The connection state: a write action is off while the rows may be old or the server refuses writes. */
  connection?: ConnectionState;
}

/**
 * The actions of one item, in menu order: "Scope to this item", then Delete, the destructive one, last. Complete and Scrap
 * (owner pick, beans-o0w9) come before Delete with their dialogs. Delete is off with the reason while `connection` forbids writes.
 */
export function itemActions(id: string, { scope, remove, connection = 'live' }: ItemActionVerbs): ItemAction[] {
  const off = connection === 'live' ? undefined : WRITES_OFF[connection];
  return [
    ...(scope ? [{ id: 'scope', label: 'Scope to this item', glyph: Focus, run: () => scope(id) }] : []),
    ...(remove ? [{ id: 'delete', label: 'Delete', glyph: Trash2, appearance: 'danger' as const, disabled: off, run: (trigger: HTMLElement | null) => remove(id, trigger) }] : [])
  ];
}
