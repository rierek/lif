import { WRITES_OFF, type ConnectionState } from './connection';

/**
 * The part of the interaction map that the first load needs: the types, the entries the item menu and the first keys use, the rules and
 * the item menu. `interactions.ts` holds the whole map; lazy code imports that one.
 */

/** Where an action holds: everywhere, on one item (or the checked ones), in the item form, on the Trash page, in the list, in the Roadmap tree, on the Board, on the Waves board, in the palette, in the description, on the saved views. */
export type InteractionScope = 'app' | 'item' | 'form' | 'trash' | 'list' | 'roadmap' | 'board' | 'waves' | 'palette' | 'editor' | 'views';

export interface Interaction {
  id: string;
  label: string;
  /** Other names, found by typing and never shown. */
  other?: string;
  group: 'App' | 'Go to' | 'Item' | 'Trash' | 'List' | 'Tree' | 'Board' | 'Waves' | 'Palette' | 'Editor' | 'Views';
  scope: InteractionScope;
  /** `KeyboardEvent.key` values, or `Mod+key` (Cmd on a Mac, Ctrl elsewhere). Only keys that are built. */
  keys?: readonly string[];
}

/**
 * One format of Copy; `second` is the key after `y`, the TUI's yank key (`yu`, the address, is the web UI's own). `starts`:
 * the submenu draws a separator before it, for the three groups item, reference and children.
 */
const copy = <Id extends string>(id: Id, label: string, second: string, starts?: true) => ({ id, label, group: 'Item', scope: 'item', keys: [`y ${second}`], starts }) as const;

export const CORE_INTERACTIONS = [
  { id: 'app.palette', label: 'Find an item or action', group: 'App', scope: 'app', keys: ['Mod+k', ':'] },
  { id: 'app.help', label: 'Show keys', group: 'App', scope: 'app', keys: ['?'] },
  { id: 'item.new', label: 'New item', group: 'App', scope: 'app', keys: ['n'] },
  // On the open item, from wherever the focus is: a key of the page, not of a row.
  { id: 'item.create', label: 'New child', group: 'Item', scope: 'app', keys: ['c'] },
  { id: 'item.open', label: 'Open', group: 'Item', scope: 'item', keys: ['Enter'] },
  { id: 'item.scope', label: 'Scope to this item', group: 'Item', scope: 'item' },
  { id: 'go.waves', label: 'Show waves', group: 'Item', scope: 'app', keys: ['W'] },
  { id: 'item.edit', label: 'Edit', group: 'Item', scope: 'item' },
  { id: 'item.complete', label: 'Complete', group: 'Item', scope: 'item' },
  { id: 'item.scrap', label: 'Scrap', group: 'Item', scope: 'item' },
  { id: 'item.delete', label: 'Delete', group: 'Item', scope: 'item' },
  // The first key of the chord; the formats follow.
  { id: 'item.copy', label: 'Copy', group: 'Item', scope: 'item', keys: ['y'] },
  copy('copy.item', 'Copy item', 'y'),
  copy('copy.meta', 'Copy front matter', 'm'),
  copy('copy.toc', 'Copy front matter and outline', 't'),
  copy('copy.line', 'Copy ID and title', 'i', true),
  copy('copy.link', 'Copy address', 'u'),
  copy('copy.children', 'Copy list with open children', 'l', true),
  copy('copy.children-full', 'Copy open children in full', 'f')
] as const satisfies readonly Interaction[];

export type CoreId = (typeof CORE_INTERACTIONS)[number]['id'];

export type CopyId = Extract<CoreId, `copy.${string}`>;

type CoreEntry = (typeof CORE_INTERACTIONS)[number];

/**
 * The formats that fit `count` items, in menu order: several items give one line each, so only ID and title, and the address.
 * `childless`: the one item has no open child; the server leaves done ones out, so "with children" would name none and is off.
 */
export const copyFormats = (count: number, childless = false) =>
  CORE_INTERACTIONS.filter((entry): entry is Extract<CoreEntry, { id: CopyId }> => entry.id.startsWith('copy.') && (count === 1 || /line|link/.test(entry.id))).map((entry) => ({
    ...entry,
    off: childless && entry.id.startsWith('copy.children') ? 'No open children' : undefined
  }));

export const interactionLabel = (id: CoreId) => CORE_INTERACTIONS.find((entry) => entry.id === id)!.label;

/** The name of a format where "Copy" already stands around it (the submenu, the key hint): "Front matter". */
export const formatName = (label: string) => label[5]!.toUpperCase() + label.slice(6);

/** What the rules need to know of the item an action is asked for. */
export interface ItemFacts {
  status: string;
  /** The status is an archive status (the item is done or dropped). */
  archived: boolean;
  /** It has children. */
  container: boolean;
}

/** `true`, or why the action does not fit the item. Menus hide a refused entry; the command palette shows the reason. */
export function allowed(id: string, { status, archived, container }: ItemFacts): true | string {
  if ((id === 'item.scope' || id === 'go.waves') && !container) return 'This item has no children.';
  if ((id === 'item.complete' || id === 'item.scrap' || id === 'item.create') && archived) return `This item is already ${status}.`;
  return true;
}

/** An entry of the item menu. */
export interface ItemAction {
  id: ItemActionId | CopyId;
  label: string;
  /** The keys that do the same outside the menu, as the row shows them. */
  keys?: string;
  /** The menu draws a separator before it: a new group starts. */
  separated?: boolean;
  /** A submenu; the entry itself then does nothing. */
  items?: readonly ItemAction[];
  /** `danger` for a destructive action (Delete). */
  appearance?: 'danger';
  /** Why the action is off (a stale or refused connection); the entry shows it under its label and does nothing. */
  disabled?: string;
  /** `trigger` is the button that opened the menu: a dialog the action opens gives the focus back to it. */
  run: (trigger: HTMLElement | null) => void;
}

/** The actions of the item menu. */
export type ItemActionId = Exclude<CoreId, 'app.help' | 'app.palette' | 'item.new' | CopyId>;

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
  /** Show the waves of the item. Pass it only when the item has children. */
  waves?: (id: string) => void;
  /** Ask to complete the item: the host opens the Complete dialog. */
  complete?: Ask;
  /** Ask to scrap the item: the host opens the Scrap dialog. */
  scrap?: Ask;
  /** Ask to delete the item: the host opens the delete dialog. */
  remove?: Ask;
  /** Open the form of a new item with this one as parent. Pass it only when the item's type can hold another (the workflow's `childTypes`). */
  create?: (id: string) => void;
  /** Copy the items in a format (`copyItems` of src/lib/copy.ts). */
  copy?: (ids: readonly string[], format: CopyId) => void;
  /** The checked items in list order, when the item is one of several checked: "Copy" then copies all of them. */
  selected?: readonly string[];
  /** The item has no child that is not done (`openParentIds`): the formats "with children" are off. */
  childless?: boolean;
  /** The item is in an archive status: it has no Complete and no Scrap (they would set one). */
  archived?: boolean;
  /** The connection state: a write action is off while the rows may be old or the server refuses writes. */
  connection?: ConnectionState;
  /** Why the item itself takes no Complete or Scrap now (its conflict, an item not in the list, its form with changes), or `undefined`. */
  itemOff?: (id: string) => string | undefined;
}

/**
 * The entries of the item menu, in menu order: Open, Edit, "Scope to this item", "Show waves", Complete, Scrap, "Copy", "New child", then Delete, the destructive one,
 * last (owner pick, beans-o0w9). "Copy N selected", about the checked items, is a group of its own before Delete. An action the rules refuse is left out. Every write action is off with the reason while `connection`
 * forbids writes; Complete and Scrap also while `itemOff` names a reason for the item (j5m4-1).
 */
export function itemActions(id: string, { open, edit, scope, waves, complete, scrap, remove, create, copy, selected, childless, archived = false, connection = 'live', itemOff }: ItemActionVerbs): ItemAction[] {
  const off = connection === 'live' ? undefined : WRITES_OFF[connection];
  const closeOff = off ?? itemOff?.(id);
  // The verbs `scope` and `waves` are there only for an item with children; the menu shows no status name.
  const facts = { status: '', archived, container: scope !== undefined || waves !== undefined };
  const actions: ItemAction[] = [];
  const add = (action: ItemActionId, run: ((trigger: HTMLElement | null) => void) | undefined, disabled?: string, separated?: boolean) => {
    if (!run || allowed(action, facts) !== true) return;
    actions.push({ id: action, label: interactionLabel(action), appearance: action === 'item.delete' ? 'danger' : undefined, separated, disabled, run });
  };
  add('item.open', open && (() => open(id)));
  add('item.edit', edit && (() => edit(id)), off);
  add('item.scope', scope && (() => scope(id)));
  add('go.waves', waves && (() => waves(id)));
  add('item.complete', complete && ((trigger) => complete(id, trigger)), closeOff);
  add('item.scrap', scrap && ((trigger) => scrap(id, trigger)), closeOff);
  const ids = selected ?? [id];
  const copying: ItemAction | undefined = copy && {
    id: 'item.copy',
    label: selected ? `Copy ${ids.length} selected` : interactionLabel('item.copy'),
    // "Copy N selected" acts on other items than the entries of this one: a group of its own, before Delete.
    separated: !!selected,
    run: () => {},
    items: copyFormats(ids.length, childless).map((format, i) => ({
      id: format.id,
      label: formatName(format.label),
      keys: format.keys[0],
      disabled: format.off,
      separated: i > 0 && format.starts,
      run: () => copy(ids, format.id)
    }))
  };
  if (copying && !selected) actions.push(copying);
  add('item.create', create && (() => create(id)), off);
  if (copying && selected) actions.push(copying);
  // Behind "Copy N selected", Delete starts a group again: it acts on this item alone.
  add('item.delete', remove && ((trigger) => remove(id, trigger)), off, !!selected);
  return actions;
}
