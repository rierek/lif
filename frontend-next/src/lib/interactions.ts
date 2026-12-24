import { CORE_INTERACTIONS, type Interaction } from './interaction-core';

export * from './interaction-core';

/**
 * The interaction map: every built action of the web UI, once, with its name, other names, group, scope, keys and rule. The item menu,
 * the keys, the help dialog and the command palette read it; none keeps a list of its own.
 */

const OTHER_NAMES: Record<string, string> = {
  'app.help': 'help shortcuts legend',
  'item.open': 'preview',
  'item.scope': 'scope list to item only children focus',
  'item.edit': 'edit item set title description rename',
  'item.complete': 'done finish close',
  'item.scrap': 'cancel drop',
  'item.delete': 'delete item remove trash'
};

export const INTERACTIONS = [
  ...CORE_INTERACTIONS.map((entry) => ({ ...entry, other: OTHER_NAMES[entry.id] })),
  { id: 'app.escape', label: 'Clear the search, else close the item', group: 'App', scope: 'app', keys: ['Escape'] },
  { id: 'app.theme', label: 'Theme', other: 'dark light colours', group: 'App', scope: 'app' },
  { id: 'go.items', label: 'Items', other: 'list backlog go to', group: 'Go to', scope: 'app' },
  { id: 'go.roadmap', label: 'Roadmap', other: 'view roadmap go to', group: 'Go to', scope: 'app' },
  { id: 'go.trash', label: 'Trash', other: 'deleted go to', group: 'Go to', scope: 'app' },
  { id: 'go.as-list', label: 'Show as list', other: 'view list switch', group: 'Go to', scope: 'app' },
  { id: 'go.as-roadmap', label: 'Show as roadmap', other: 'view roadmap switch', group: 'Go to', scope: 'app' },
  { id: 'app.search', label: 'Search this list', other: 'filter focus filter search items', group: 'Go to', scope: 'app' },
  { id: 'item.status', label: 'Set status', other: 'change state', group: 'Item', scope: 'item' },
  { id: 'item.type', label: 'Set type', other: 'change kind', group: 'Item', scope: 'item' },
  { id: 'item.priority', label: 'Set priority', other: 'change importance', group: 'Item', scope: 'item' },
  { id: 'item.parent', label: 'Move to parent', other: 'set parent', group: 'Item', scope: 'item' },
  { id: 'item.tags', label: 'Edit tags', other: 'set tags create tag label', group: 'Item', scope: 'item' },
  { id: 'item.links', label: 'Edit dependencies', other: 'set blocking blocked by', group: 'Item', scope: 'item' },
  { id: 'copy.id', label: 'Copy ID', other: 'yank', group: 'Item', scope: 'item' },
  { id: 'item.save', label: 'Save the form and stay', group: 'Item', scope: 'form', keys: ['Mod+s'] },
  { id: 'trash.restore', label: 'Restore', group: 'Trash', scope: 'trash' },
  { id: 'trash.empty', label: 'Empty trash', group: 'Trash', scope: 'trash' },
  { id: 'tree.down', label: 'Move down', group: 'Tree', scope: 'roadmap', keys: ['j', 'ArrowDown'] },
  { id: 'tree.up', label: 'Move up', group: 'Tree', scope: 'roadmap', keys: ['k', 'ArrowUp'] },
  { id: 'tree.unfold', label: 'Unfold; on an open row, go to its first row', group: 'Tree', scope: 'roadmap', keys: ['l', 'ArrowRight'] },
  { id: 'tree.fold', label: 'Fold; on a folded row, go to its parent', group: 'Tree', scope: 'roadmap', keys: ['h', 'ArrowLeft'] },
  { id: 'tree.open', label: 'Open the item; on a group, fold it', group: 'Tree', scope: 'roadmap', keys: ['Enter', ' '] },
  { id: 'tree.first', label: 'Go to the first row', group: 'Tree', scope: 'roadmap', keys: ['g', 'Home'] },
  { id: 'tree.last', label: 'Go to the last row', group: 'Tree', scope: 'roadmap', keys: ['G', 'End'] },
  { id: 'tree.page', label: 'Move ten rows', group: 'Tree', scope: 'roadmap', keys: ['PageUp', 'PageDown'] }
] as const satisfies readonly Interaction[];

export type InteractionId = (typeof INTERACTIONS)[number]['id'];

const BY_ID = new Map<string, Interaction>(INTERACTIONS.map((entry) => [entry.id, entry]));

export const interaction = (id: InteractionId): Interaction => BY_ID.get(id)!;

const KEY_NAMES: Record<string, string> = { ' ': 'Space', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };

/** A key as a person reads it on their keyboard. */
export function keyText(key: string, mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)): string {
  if (key.startsWith('Mod+')) return mac ? `⌘${key.slice(4).toUpperCase()}` : `Ctrl ${key.slice(4).toUpperCase()}`;
  return KEY_NAMES[key] ?? key;
}

/** What the command palette and the single-letter keys act on. */
export type ActionTarget = { kind: 'item'; id: string } | { kind: 'selection'; ids: readonly string[] } | { kind: 'none' };

/**
 * The target, by where the focus is: the drawer that has it, else the checked rows, else the row with the focus, else the open drawer,
 * else nothing.
 */
export function targetOf({ drawerFocus, checked, rowFocus, drawer }: { drawerFocus: string | null; checked: ReadonlySet<string>; rowFocus: string | null; drawer: string | null }): ActionTarget {
  if (drawerFocus) return { kind: 'item', id: drawerFocus };
  if (checked.size > 0) return { kind: 'selection', ids: [...checked] };
  const id = rowFocus ?? drawer;
  return id ? { kind: 'item', id } : { kind: 'none' };
}
