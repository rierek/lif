import type { PaletteStep } from './app-overlays';
import type { Glyph } from './glyphs';
import { WRITES_OFF, type ConnectionState } from './connection';

/**
 * The part of the interaction map that the first load needs: the types, the entries the item menu and the first keys use, the rules and
 * the item menu. `interactions.ts` holds the whole map; lazy code imports that one.
 */

/** Where an action holds: everywhere, on one item (or the checked ones), in the item form, on the Trash page, in the list, in the Roadmap tree, on the Board, on the Waves board, in the palette, in the description, on the saved views. */
export type InteractionScope = 'app' | 'item' | 'open' | 'form' | 'trash' | 'start' | 'list' | 'roadmap' | 'board' | 'waves' | 'palette' | 'editor' | 'views';

export interface Interaction {
  id: string;
  label: string;
  /** Other names, found by typing and never shown. */
  other?: string;
  group: 'App' | 'Go to' | 'Item' | 'Trash' | 'Start' | 'List' | 'Tree' | 'Board' | 'Waves' | 'Palette' | 'Editor' | 'Views';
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
  { id: 'app.help', label: 'Keys and legend', group: 'App', scope: 'app', keys: ['?'] },
  { id: 'go.start', label: 'Start', group: 'Go to', scope: 'app', keys: ['R'] },
  { id: 'item.new', label: 'New item', group: 'App', scope: 'app', keys: ['n'] },
  { id: 'app.search', label: 'Search this list', group: 'Go to', scope: 'app', keys: ['/'] },
  { id: 'app.undo', label: 'Undo', group: 'App', scope: 'app', keys: ['u'] },
  // The names of the palette rows that do the same on Items.
  { id: 'app.list', label: 'Show as list', group: 'Go to', scope: 'app', keys: ['L'] },
  { id: 'app.roadmap', label: 'Show as roadmap', group: 'Go to', scope: 'app', keys: ['M'] },
  // On the open item, from wherever the focus is: a key of the page, not of a row.
  { id: 'item.create', label: 'New child', group: 'Item', scope: 'open', keys: ['c'] },
  { id: 'item.open', label: 'Open', group: 'Item', scope: 'item', keys: ['Enter'] },
  { id: 'item.menu', label: 'Open the item menu', group: 'Item', scope: 'item', keys: ['Shift+F10', 'ContextMenu'] },
  { id: 'item.scope', label: 'Show only the items below this one', group: 'Item', scope: 'item' },
  { id: 'item.in-roadmap', label: 'Show in Roadmap', group: 'Item', scope: 'item' },
  { id: 'go.waves', label: 'Show waves', group: 'Item', scope: 'app', keys: ['W'] },
  { id: 'item.edit', label: 'Edit', group: 'Item', scope: 'item', keys: ['e'] },
  { id: 'item.status', label: 'Set status', other: 'change state', group: 'Item', scope: 'item', keys: ['s'] },
  { id: 'item.type', label: 'Set type', other: 'change kind', group: 'Item', scope: 'item', keys: ['t'] },
  { id: 'item.priority', label: 'Set priority', other: 'change importance', group: 'Item', scope: 'item', keys: ['p'] },
  { id: 'item.parent', label: 'Move to parent', other: 'set parent', group: 'Item', scope: 'item', keys: ['a'] },
  { id: 'item.tags', label: 'Edit tags', other: 'set tags create tag label', group: 'Item', scope: 'item', keys: ['g'] },
  { id: 'item.complete', label: 'Complete', group: 'Item', scope: 'item' },
  { id: 'item.scrap', label: 'Scrap', group: 'Item', scope: 'item' },
  { id: 'item.archive', label: 'Archive', group: 'Item', scope: 'item' },
  { id: 'item.unarchive', label: 'Unarchive', group: 'Item', scope: 'item' },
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

/** A title inside the words of a menu entry: a long one is cut, so that the entry stays one line. */
const cutTitle = (title: string) => {
  // By code points: a cut between the two halves of an emoji leaves a broken sign.
  const signs = Array.from(title);
  return signs.length > 26 ? `${signs.slice(0, 25).join('').trimEnd()}…` : title;
};

/** The name of the list scope action where the item is known by its title. */
const showOnly = (title: string) => `Show only items in “${cutTitle(title)}”`;

/** The name of a format where "Copy" already stands around it (the submenu, the key hint): "Front matter". */
export const formatName = (label: string) => label[5]!.toUpperCase() + label.slice(6);

/** What the rules need to know of the item an action is asked for. */
export interface ItemFacts {
  status: string;
  /** The status is an archive status (the item is done or dropped). */
  finished: boolean;
  /** It has children. */
  container: boolean;
  /** Its file lies in the archive. */
  archived?: boolean;
}

/** What an archived item offers: it reads, and it comes back. */
const ON_ARCHIVED: Record<string, true> = { 'item.open': true, 'go.waves': true, 'item.copy': true, 'copy.id': true, 'item.unarchive': true };

/** Why nothing changes an archived item. */
export const ARCHIVED_REASON = 'This item is archived. Unarchive it to change it.';

/** `true`, or why the action does not fit the item. Menus hide a refused entry; the command palette shows the reason. */
export function allowed(id: string, { status, finished, container, archived = false }: ItemFacts): true | string {
  if (archived && !ON_ARCHIVED[id]) return ARCHIVED_REASON;
  if (!archived && id === 'item.unarchive') return 'This item is not archived.';
  if ((id === 'item.scope' || id === 'go.waves') && !container) return 'This item has no children.';
  if ((id === 'item.complete' || id === 'item.scrap' || id === 'item.create') && finished) return `This item is already ${status}.`;
  if (id === 'item.archive' && !finished) return 'Only finished items can be archived.';
  return true;
}

/** The key a menu entry shows: the single key of the action. `Enter` is no hint, and `c` acts on the open item only. */
const menuKey = (id: CoreId): string | undefined => {
  const key = (CORE_INTERACTIONS as readonly Interaction[]).find((entry) => entry.id === id)!.keys?.[0];
  return id === 'item.open' || id === 'item.create' ? undefined : key;
};

/** An entry of the item menu. */
export interface ItemAction {
  id: ItemActionId | CopyId | MoveId | ShowInId | FoldId | 'item.type' | 'item.priority' | 'item.tags';
  label: string;
  /** The glyph of an entry the menu does not know itself. */
  glyph?: Glyph;
  /** The keys that do the same outside the menu, as the row shows them. */
  keys?: string;
  /** A key that a screen reader hears and no hint shows: it acts on the open item only, and the entry may be of a row. */
  shortcut?: string;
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

/** The entries of "Move" and "Move to parent…" (`move-actions.ts`). */
export type MoveId = 'item.move' | 'item.first' | 'item.up' | 'item.down' | 'item.last' | 'item.unparent' | 'item.parent';

/** "Show only items in “X”" for an ancestor of the item; the second form is an entry of its submenu. */
export type ShowInId = 'item.show-in' | `item.show-in:${string}`;

/** "Expand all below" and "Collapse all below" of a row of the Roadmap (`roadmap-view.tsx`). */
export type FoldId = 'item.expand-all' | 'item.collapse-all';

/** The actions of the item menu. */
export type ItemActionId = Exclude<CoreId, 'item.menu' | 'app.help' | 'app.palette' | 'app.search' | 'app.undo' | 'app.list' | 'app.roadmap' | 'go.start' | 'item.new' | 'item.type' | 'item.priority' | 'item.parent' | 'item.tags' | CopyId>;

/** A verb that opens a dialog: `trigger` is the menu button, where the focus returns on Cancel. */
type Ask = (id: string, trigger: HTMLElement | null) => void;

/** What a host can do with an item. A host passes the verbs it has; an action is offered only for a verb that is there. */
export interface ItemActionVerbs {
  /** The title of the item: the scope entry names it. */
  title?: string;
  /** Open the item (a row menu while a click on the row checks it instead). */
  open?: (id: string) => void;
  /** Open the item with its edit form (the row menu; the drawer has its own pencil). */
  edit?: (id: string) => void;
  /** Set the list scope to the item. Pass it only when the item can scope the list (it has children). */
  scope?: (id: string) => void;
  /** The ancestors of the open item, the nearest first: the list can then show only the items in one of them. */
  above?: readonly { id: string; title: string }[];
  /** Set the list scope to an item of `above`. */
  showIn?: (id: string) => void;
  /** Show the item in the Roadmap, unfolded and focused. */
  roadmap?: (id: string) => void;
  /** Why the Roadmap does not show the item (`roadmapOff`): the entry is off with it. */
  roadmapOff?: string;
  /** Show the waves of the item. Pass it only when the item has children. */
  waves?: (id: string) => void;
  /** Ask for another status: the host opens the step of the command palette that chooses it. */
  status?: Ask;
  /** Ask to complete the item: the host opens the Complete dialog. */
  complete?: Ask;
  /** Ask to scrap the item: the host opens the Scrap dialog. */
  scrap?: Ask;
  /** Ask to delete the item: the host opens the delete dialog. */
  remove?: Ask;
  /** Ask to archive the item: the host moves it at once and offers Undo. */
  archive?: Ask;
  /** Ask to take the item out of the archive. `title` names it in the message: an archived item has no row of the list. */
  unarchive?: (id: string, trigger: HTMLElement | null, title?: string) => void;
  /** Open the form of a new item with this one as parent. Pass it only when the item's type can hold another (the workflow's `childTypes`). */
  create?: (id: string) => void;
  /** "Move" and "Move to parent…" of this item (`moveActions`): a live item on a host that shows the hand order. */
  move?: readonly ItemAction[];
  /** Fold entries of a tree, behind "Show only items in …": only a row with children has them. */
  fold?: readonly ItemAction[];
  /** Copy the items in a format (`copyItems` of src/lib/copy.ts). */
  copy?: (ids: readonly string[], format: CopyId) => void;
  /** The item has no child that is not done (`openParentIds`): the formats "with children" are off. */
  childless?: boolean;
  /** The item is in an archive status: it has no Complete and no Scrap (they would set one), and it can be archived. */
  finished?: boolean;
  /** The item's file lies in the archive: its menu reads and unarchives, nothing else. */
  archived?: boolean;
  /** The connection state: a write action is off while the rows may be old or the server refuses writes. */
  connection?: ConnectionState;
  /** Why the item itself takes no Complete, Scrap or move now (its conflict, a write on its way, its form with changes), or `undefined`. */
  itemOff?: (id: string) => string | undefined;
}

/** "Copy" with its formats, of one item or of the checked ones. */
function copyEntry(ids: readonly string[], label: string, copy: (ids: readonly string[], format: CopyId) => void, childless?: boolean): ItemAction {
  return {
    id: 'item.copy',
    label,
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
}

/** What the palette does to all checked rows at once. */
const SELECTION_STEPS = [
  ['status', 'item.status'],
  ['type', 'item.type'],
  ['priority', 'item.priority'],
  ['parent', 'item.parent'],
  ['tags', 'item.tags']
] as const satisfies readonly (readonly [PaletteStep, CoreId])[];

/**
 * The menu of the checked rows (D108), in place of the one of a row among them: the steps of the palette for all of them, then
 * "Copy N selected". Archived items take no step. Archive and Uncheck stay in the bulk bar.
 */
export function selectionActions(ids: readonly string[], { step, copy, connection = 'live' }: { step?: (step: PaletteStep, trigger: HTMLElement | null) => void; copy?: ItemActionVerbs['copy']; connection?: ConnectionState }): ItemAction[] {
  const off = connection === 'live' ? undefined : WRITES_OFF[connection];
  const actions: ItemAction[] = step
    ? SELECTION_STEPS.map(([name, id]) => ({ id, label: `${interactionLabel(id)}…`, keys: menuKey(id), disabled: off, run: (trigger) => step(name, trigger) }))
    : [];
  if (copy) actions.push({ ...copyEntry(ids, `Copy ${ids.length} selected`, copy), separated: actions.length > 0 });
  return actions;
}

/**
 * The entries of the item menu, in menu order: Open, Edit, "Show only items in …" (the item itself, or an ancestor of the open one), "Show in Roadmap", the fold entries of a tree, "Show waves", "Set status…", Complete, Scrap, "Move", "Move to parent…", "Copy", "New child", Archive or Unarchive, then Delete, the destructive one,
 * last (owner pick, beans-o0w9). An action the rules refuse is left out: Complete and Scrap never stand beside Archive,
 * and an archived item has Show waves, Copy and Unarchive. Every write action is off with the reason while `connection` forbids writes; Complete, Scrap and the moves also while `itemOff` names
 * a reason for the item (j5m4-1).
 */
export function itemActions(id: string, { title, open, edit, scope, above = [], showIn, roadmap, roadmapOff, waves, status, complete, scrap, move, fold, remove, archive, unarchive, create, copy, childless, finished = false, archived = false, connection = 'live', itemOff }: ItemActionVerbs): ItemAction[] {
  const off = connection === 'live' ? undefined : WRITES_OFF[connection];
  const closeOff = off ?? itemOff?.(id);
  // The verbs `scope` and `waves` are there only for an item with children; the menu shows no status name.
  const facts = { status: '', finished, archived, container: scope !== undefined || waves !== undefined };
  const actions: ItemAction[] = [];
  const add = (action: ItemActionId, run: ((trigger: HTMLElement | null) => void) | undefined, disabled?: string) => {
    if (!run || allowed(action, facts) !== true) return;
    actions.push({ id: action, label: interactionLabel(action), keys: menuKey(action), shortcut: action === 'item.create' ? 'c' : undefined, appearance: action === 'item.delete' ? 'danger' : undefined, disabled, run });
  };
  add('item.open', open && (() => open(id)));
  add('item.edit', edit && (() => edit(id)), off);
  add('item.scope', scope && (() => scope(id)));
  const scoping = actions.find((action) => action.id === 'item.scope');
  if (scoping && title !== undefined) scoping.label = showOnly(title);
  if (showIn && above.length > 0) {
    const [nearest] = above;
    actions.push(
      above.length === 1
        ? { id: 'item.show-in', label: showOnly(nearest!.title), run: () => showIn(nearest!.id) }
        : { id: 'item.show-in', label: 'Show only items in…', run: () => {}, items: above.map((a) => ({ id: `item.show-in:${a.id}`, label: `“${a.title}”`, run: () => showIn(a.id) })) }
    );
  }
  add('item.in-roadmap', roadmap && (() => roadmap(id)), roadmapOff);
  if (fold) actions.push(...fold);
  add('go.waves', waves && (() => waves(id)));
  if (status && allowed('item.status', facts) === true) actions.push({ id: 'item.status', label: `${interactionLabel('item.status')}…`, keys: menuKey('item.status'), disabled: closeOff, run: (trigger) => status(id, trigger) });
  add('item.complete', complete && ((trigger) => complete(id, trigger)), closeOff);
  add('item.scrap', scrap && ((trigger) => scrap(id, trigger)), closeOff);
  if (move) actions.push(...move.map((entry) => ({ ...entry, disabled: closeOff ?? entry.disabled })));
  if (copy) actions.push(copyEntry([id], interactionLabel('item.copy'), copy, childless));
  add('item.create', create && (() => create(id)), off);
  add('item.archive', archive && ((trigger) => archive(id, trigger)), closeOff);
  add('item.unarchive', unarchive && ((trigger) => unarchive(id, trigger)), closeOff);
  add('item.delete', remove && ((trigger) => remove(id, trigger)), off);
  return actions;
}
