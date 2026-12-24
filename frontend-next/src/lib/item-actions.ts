import { WRITES_OFF, type ConnectionState } from './connection';

/** One action on an item: what the item menu and the row actions of the table offer. */
/** The actions there are; the item menu draws each with its glyph (the glyphs load with the menu, not with the list). */
export type ItemActionId = 'open' | 'edit' | 'scope' | 'complete' | 'scrap' | 'delete';

export interface ItemAction {
  id: ItemActionId;
  label: string;
  /** `danger` for a destructive action (Delete). */
  appearance?: 'danger';
  /** Why the action is off (a stale or refused connection); the entry shows it under its label and does nothing. */
  disabled?: string;
  /** `trigger` is the button that opened the menu: a dialog the action opens gives the focus back to it. */
  run: (trigger: HTMLElement | null) => void;
}

/** A verb that opens a dialog: `trigger` is the menu button, where the focus returns on Cancel. */
type Ask = (id: string, trigger: HTMLElement | null) => void;

/** What a host can do with an item. A host passes the verbs it has; an action is offered only for a verb that is there. */
export interface ItemActionVerbs {
  /** Open the item (a row menu while a click on the row checks it instead). */
  open?: (id: string) => void;
  /** Open the item with its edit form (the row menu; the drawer has its own pencil). */
  edit?: (id: string) => void;
  /** Set the list scope to the item. Pass it only when the item can scope the list (it has children). */
  scope?: (id: string) => void;
  /** Ask to complete the item: the host opens the Complete dialog. */
  complete?: Ask;
  /** Ask to scrap the item: the host opens the Scrap dialog. */
  scrap?: Ask;
  /** Ask to delete the item: the host opens the delete dialog. */
  remove?: Ask;
  /** The item is in an archive status: it has no Complete and no Scrap (they would set one). */
  archived?: boolean;
  /** The connection state: a write action is off while the rows may be old or the server refuses writes. */
  connection?: ConnectionState;
  /** Why the item itself takes no Complete or Scrap now (its conflict, an item not in the list, its form with changes), or `undefined`. */
  itemOff?: (id: string) => string | undefined;
}

/**
 * The actions of one item, in menu order: Open, Edit, "Scope to this item", Complete, Scrap, then Delete, the destructive one, last (owner pick,
 * beans-o0w9). Complete and Scrap show only for an item outside the archive statuses. Every write action is off with the reason while
 * `connection` forbids writes; Complete and Scrap also while `itemOff` names a reason for the item (j5m4-1).
 */
export function itemActions(id: string, { open, edit, scope, complete, scrap, remove, archived = false, connection = 'live', itemOff }: ItemActionVerbs): ItemAction[] {
  const off = connection === 'live' ? undefined : WRITES_OFF[connection];
  const closeOff = off ?? itemOff?.(id);
  const actions: ItemAction[] = [];
  if (open) actions.push({ id: 'open', label: 'Open', run: () => open(id) });
  if (edit) actions.push({ id: 'edit', label: 'Edit', disabled: off, run: () => edit(id) });
  if (scope) actions.push({ id: 'scope', label: 'Scope to this item', run: () => scope(id) });
  if (complete && !archived) actions.push({ id: 'complete', label: 'Complete', disabled: closeOff, run: (trigger) => complete(id, trigger) });
  if (scrap && !archived) actions.push({ id: 'scrap', label: 'Scrap', disabled: closeOff, run: (trigger) => scrap(id, trigger) });
  if (remove) actions.push({ id: 'delete', label: 'Delete', appearance: 'danger', disabled: off, run: (trigger) => remove(id, trigger) });
  return actions;
}
