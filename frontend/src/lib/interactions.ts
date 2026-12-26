import { CORE_INTERACTIONS, type Interaction } from './interaction-core';

export * from './interaction-core';

/**
 * The interaction map: every built action of the web UI, once, with its name, other names, group, scope, keys and rule. The item menu,
 * the keys, the help dialog and the command palette read it; none keeps a list of its own.
 */

const OTHER_NAMES: Record<string, string> = {
  'app.help': 'help shortcuts legend',
  'go.start': 'today home next ready blocked changed',
  'item.open': 'preview',
  'item.scope': 'scope list to item only children focus',
  'item.in-roadmap': 'roadmap tree reveal where in the plan',
  'go.waves': 'waves graph dependencies board view go to',
  'item.edit': 'edit item set title description rename',
  'item.complete': 'done finish close',
  'item.scrap': 'cancel drop',
  'item.archive': 'put away',
  'item.unarchive': 'restore bring back',
  'item.delete': 'delete item remove trash',
  'item.new': 'create item add',
  'item.create': 'create child add'
};

export const INTERACTIONS = [
  ...CORE_INTERACTIONS.map((entry) => ({ ...entry, other: OTHER_NAMES[entry.id] })),
  { id: 'app.theme', label: 'Theme', other: 'dark light colours', group: 'App', scope: 'app' },
  { id: 'go.items', label: 'Items', other: 'list backlog go to', group: 'Go to', scope: 'app' },
  { id: 'go.roadmap', label: 'Roadmap', other: 'view roadmap go to', group: 'Go to', scope: 'app' },
  // Not "Archive" alone: in a search it would stand beside the action of that name.
  { id: 'go.archive', label: 'Go to Archive', other: 'archived', group: 'Go to', scope: 'app' },
  { id: 'go.problems', label: 'Go to Problems', other: 'integrity check broken links errors warnings', group: 'Go to', scope: 'app' },
  { id: 'go.trash', label: 'Trash', other: 'deleted go to', group: 'Go to', scope: 'app' },
  { id: 'go.as-list', label: 'Show as list', other: 'view list switch', group: 'Go to', scope: 'app' },
  { id: 'go.as-roadmap', label: 'Show as roadmap', other: 'view roadmap switch', group: 'Go to', scope: 'app' },
  { id: 'go.as-board', label: 'Show as board', other: 'view board kanban columns switch', group: 'Go to', scope: 'app' },
  { id: 'go.as-waves', label: 'Show as waves', other: 'view waves graph dependencies switch', group: 'Go to', scope: 'app' },
  { id: 'item.first', label: 'Move to the top', other: 'order top bottom first', group: 'Item', scope: 'item' },
  { id: 'item.up', label: 'Move up', other: 'order top bottom', group: 'Item', scope: 'item' },
  { id: 'item.down', label: 'Move down', other: 'order top bottom', group: 'Item', scope: 'item' },
  { id: 'item.last', label: 'Move to the bottom', other: 'order top bottom last', group: 'Item', scope: 'item' },
  { id: 'item.unparent', label: 'Out of its parent', other: 'remove parent', group: 'Item', scope: 'item' },
  { id: 'item.links', label: 'Edit dependencies', other: 'set blocking blocked by', group: 'Item', scope: 'item' },
  { id: 'copy.id', label: 'Copy ID', other: 'yank', group: 'Item', scope: 'item' },
  // The twins of the arrows, wherever those move (`arrowKey` of `single-keys.ts`); no list names them again.
  { id: 'app.move', label: 'Move like the arrows: up, down, left, right', group: 'App', scope: 'app', keys: ['i', 'k', 'j', 'l'] },
  { id: 'item.save', label: 'Save the form and stay', group: 'Item', scope: 'form', keys: ['Mod+s'] },
  { id: 'trash.restore', label: 'Restore', group: 'Trash', scope: 'trash' },
  { id: 'trash.empty', label: 'Empty trash', group: 'Trash', scope: 'trash' },
  // Start: the keys its view handles itself.
  { id: 'start.move', label: 'Previous and next row', group: 'Start', scope: 'start', keys: ['ArrowUp', 'ArrowDown'] },
  { id: 'start.ends', label: 'First and last row', group: 'Start', scope: 'start', keys: ['Home', 'End'] },
  { id: 'start.open', label: 'Open the item', group: 'Start', scope: 'start', keys: ['Enter', ' '] },
  { id: 'start.escape', label: 'Close the open item', group: 'Start', scope: 'start', keys: ['Escape'] },
  // The list: the keys the table (`data-table.tsx`) and the item table handle themselves; a test holds both together.
  { id: 'list.down', label: 'Move down', group: 'List', scope: 'list', keys: ['ArrowDown'] },
  { id: 'list.up', label: 'Move up', group: 'List', scope: 'list', keys: ['ArrowUp'] },
  { id: 'list.first', label: 'Go to the first row', group: 'List', scope: 'list', keys: ['Home'] },
  { id: 'list.last', label: 'Go to the last row', group: 'List', scope: 'list', keys: ['End'] },
  { id: 'list.unfold', label: 'Unfold a section', group: 'List', scope: 'list', keys: ['ArrowRight'] },
  { id: 'list.fold', label: 'Fold a section', group: 'List', scope: 'list', keys: ['ArrowLeft'] },
  { id: 'list.check', label: 'Check or uncheck the row', group: 'List', scope: 'list', keys: [' '] },
  { id: 'list.check-range', label: 'Check the rows up to this one', group: 'List', scope: 'list', keys: ['Shift+ '] },
  { id: 'list.check-all', label: 'Check all rows', group: 'List', scope: 'list', keys: ['Mod+a'] },
  { id: 'list.escape', label: 'Uncheck all rows; with none checked, close the item', group: 'List', scope: 'list', keys: ['Escape'] },
  // The palette's own keys (the kit part handles them).
  { id: 'palette.move', label: 'Move to a row', group: 'Palette', scope: 'palette', keys: ['ArrowUp', 'ArrowDown'] },
  { id: 'palette.run', label: 'Run the row', group: 'Palette', scope: 'palette', keys: ['Enter'] },
  { id: 'palette.close', label: 'Close; in a step, go back', group: 'Palette', scope: 'palette', keys: ['Escape'] },
  { id: 'palette.back', label: 'In a step with an empty field, go back', group: 'Palette', scope: 'palette', keys: ['Backspace'] },
  // The description in the edit form: the editor's own keys; a test holds them together with `markdown-commands.ts`.
  { id: 'editor.link', label: 'Link an item', group: 'Editor', scope: 'editor', keys: ['[['] },
  { id: 'editor.insert', label: 'Insert a block', group: 'Editor', scope: 'editor', keys: ['/'] },
  { id: 'editor.bold', label: 'Bold', group: 'Editor', scope: 'editor', keys: ['Mod+b'] },
  { id: 'editor.italic', label: 'Italic', group: 'Editor', scope: 'editor', keys: ['Mod+i'] },
  { id: 'editor.task', label: 'Task line', group: 'Editor', scope: 'editor', keys: ['Mod+l'] },
  { id: 'editor.code', label: 'Inline code', group: 'Editor', scope: 'editor', keys: ['Mod+Shift+c'] },
  { id: 'editor.code-block', label: 'Code block', group: 'Editor', scope: 'editor', keys: ['Alt+Shift+c'] },
  { id: 'editor.indent', label: 'Indent a list line', group: 'Editor', scope: 'editor', keys: ['Tab', 'Mod+Alt+Shift+ArrowRight'] },
  { id: 'editor.outdent', label: 'Outdent a list line', group: 'Editor', scope: 'editor', keys: ['Shift+Tab', 'Mod+Alt+Shift+ArrowLeft'] },
  { id: 'editor.next', label: 'Continue the list or quote', group: 'Editor', scope: 'editor', keys: ['Enter'] },
  // The saved views in the sidebar.
  { id: 'view.open', label: 'Open the view at that place', group: 'Views', scope: 'views', keys: ['1–9'] },
  { id: 'view.rename', label: 'Rename the focused view', group: 'Views', scope: 'views', keys: ['F2'] },
  { id: 'view.up', label: 'Move the focused view up', group: 'Views', scope: 'views', keys: ['Alt+ArrowUp'] },
  { id: 'view.down', label: 'Move the focused view down', group: 'Views', scope: 'views', keys: ['Alt+ArrowDown'] },
  { id: 'view.delete', label: 'Delete the focused view', group: 'Views', scope: 'views', keys: ['Delete'] },
  { id: 'tree.escape', label: 'Clear the search, else close the item', group: 'Tree', scope: 'roadmap', keys: ['Escape'] },
  { id: 'tree.down', label: 'Move down', group: 'Tree', scope: 'roadmap', keys: ['ArrowDown'] },
  { id: 'tree.up', label: 'Move up', group: 'Tree', scope: 'roadmap', keys: ['ArrowUp'] },
  { id: 'tree.unfold', label: 'Unfold; on an open row, go to its first row', group: 'Tree', scope: 'roadmap', keys: ['ArrowRight'] },
  { id: 'tree.fold', label: 'Fold; on a folded row, go to its parent', group: 'Tree', scope: 'roadmap', keys: ['ArrowLeft'] },
  { id: 'tree.open', label: 'Open the item; on a group, fold it', group: 'Tree', scope: 'roadmap', keys: ['Enter', ' '] },
  { id: 'tree.first', label: 'Go to the first row', group: 'Tree', scope: 'roadmap', keys: ['Home'] },
  { id: 'tree.last', label: 'Go to the last row', group: 'Tree', scope: 'roadmap', keys: ['End'] },
  { id: 'tree.page', label: 'Move ten rows', group: 'Tree', scope: 'roadmap', keys: ['PageUp', 'PageDown'] },
  // The Board (`board-grid.tsx` reads these).
  { id: 'board.column', label: 'Move to the card above or below', group: 'Board', scope: 'board', keys: ['ArrowUp', 'ArrowDown'] },
  { id: 'board.across', label: 'Move to the column before or after', group: 'Board', scope: 'board', keys: ['ArrowLeft', 'ArrowRight'] },
  { id: 'board.ends', label: 'Go to the first or last card', group: 'Board', scope: 'board', keys: ['Home', 'End'] },
  { id: 'board.open', label: 'Open the item; on a lane head, fold or unfold', group: 'Board', scope: 'board', keys: ['Enter', ' '] },
  { id: 'board.shift', label: 'Move the card one column', group: 'Board', scope: 'board', keys: ['Shift+ArrowLeft', 'Shift+ArrowRight'] },
  { id: 'board.status', label: 'Set the status of the card or lane', group: 'Board', scope: 'board', keys: ['s'] },
  { id: 'board.fold', label: 'On a lane head: fold, unfold', group: 'Board', scope: 'board', keys: ['ArrowLeft', 'ArrowRight'] },
  { id: 'board.escape', label: 'Clear the search, else close the item', group: 'Board', scope: 'board', keys: ['Escape'] },
  // The Waves board (`use-wave-keys.ts` reads these).
  { id: 'waves.wave', label: 'Move to the card above or below', group: 'Waves', scope: 'waves', keys: ['ArrowUp', 'ArrowDown'] },
  { id: 'waves.across', label: 'Move to the wave before or after', group: 'Waves', scope: 'waves', keys: ['ArrowLeft', 'ArrowRight'] },
  { id: 'waves.ends', label: 'Go to the first or last card', group: 'Waves', scope: 'waves', keys: ['Home', 'End'] },
  { id: 'waves.open', label: 'Open the item; on an arrow, go to Remove', group: 'Waves', scope: 'waves', keys: ['Enter', ' '] },
  { id: 'waves.into', label: 'Show the waves of the card', group: 'Waves', scope: 'waves', keys: ['o'] },
  { id: 'waves.parent', label: 'Show the waves of the parent', group: 'Waves', scope: 'waves', keys: ['Backspace'] },
  { id: 'waves.draw', label: 'Draw a dependency from the card; on a second card, which then waits for the first, store it', group: 'Waves', scope: 'waves', keys: ['b'] },
  { id: 'waves.arrow-previous', label: 'Go to the previous arrow of the card', group: 'Waves', scope: 'waves', keys: ['[', 'Shift+ArrowUp'] },
  { id: 'waves.arrow-next', label: 'Go to the next arrow of the card', group: 'Waves', scope: 'waves', keys: [']', 'Shift+ArrowDown'] },
  { id: 'waves.remove', label: 'Remove the dependency of the arrow', group: 'Waves', scope: 'waves', keys: ['Delete', 'Backspace'] },
  { id: 'waves.fit', label: 'Fit the board', group: 'Waves', scope: 'waves', keys: ['f'] },
  { id: 'waves.path', label: 'Critical path on or off', group: 'Waves', scope: 'waves', keys: ['c'] },
  { id: 'waves.escape', label: 'Stop drawing, leave the arrow or close a message; else clear the search, else close the item', group: 'Waves', scope: 'waves', keys: ['Escape'] }
] as const satisfies readonly Interaction[];

export type InteractionId = (typeof INTERACTIONS)[number]['id'];

const BY_ID = new Map<string, Interaction>(INTERACTIONS.map((entry) => [entry.id, entry]));

export const interaction = (id: InteractionId): Interaction => BY_ID.get(id)!;

const KEY_NAMES: Record<string, string> = { ' ': 'Space', ContextMenu: 'Menu', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };

/** A key as a person reads it on their keyboard. */
export function keyText(key: string, mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)): string {
  const held = key.match(/^(?:(?:Mod|Alt|Shift)\+)*/)![0];
  const last = key.slice(held.length);
  const names = held.split('+').slice(0, -1).map((name) => (name === 'Mod' ? (mac ? '⌘' : 'Ctrl') : mac ? (name === 'Shift' ? '⇧' : '⌥') : name));
  const shown = KEY_NAMES[last] ?? (names.length && last.length === 1 ? last.toUpperCase() : last);
  return mac ? `${names.join('')}${shown}` : [...names, shown].join(' ');
}

/**
 * Why an item of type `name` takes no parent, or `undefined`: its configuration names none, or no configured type ranks above it
 * (the rule of the server's `eligibleParentFor`).
 */
export function noParentReason(name: string, types: readonly { name: string; rank: number | null; allowedParents: readonly string[] | null }[]): string | undefined {
  const type = types.find((entry) => entry.name === name);
  if (!type) return undefined;
  const has = type.allowedParents ? type.allowedParents.length > 0 : type.rank === null || types.some((other) => other.rank !== null && other.rank < type.rank!);
  return has ? undefined : `An item of type ${name} has no parent.`;
}

/** What the command palette and the single-letter keys act on. */
export type ActionTarget = { kind: 'item'; id: string } | { kind: 'selection'; ids: readonly string[] } | { kind: 'none' };

/**
 * The palette step a key asks for, where it can act (`off`: why the one item takes none; checked rows say it in the step itself).
 * `null`: the palette opens at its first page, which says why.
 */
export function keyStep<Step extends string>(step: Step, target: ActionTarget, live: boolean, off: (id: string) => unknown): Step | null {
  if (!live || target.kind === 'none') return null;
  return target.kind === 'selection' || !off(target.id) ? step : null;
}

/** Why the one item takes no step now, as `keyStep` asks: it is not listed, a write holds it, or its type takes no parent. */
export function stepOff(step: string, row: { type: string } | undefined, held: unknown, types: Parameters<typeof noParentReason>[1]): unknown {
  if (!row) return true;
  return held || (step === 'parent' && noParentReason(row.type, types));
}

/** The one item `e` opens the form of: the target, or the one checked row; `undefined` where nothing can be edited now. */
export function editTarget(target: ActionTarget, live: boolean, off: (id: string) => unknown): string | undefined {
  const ids = target.kind === 'item' ? [target.id] : target.kind === 'selection' ? target.ids : [];
  return live && ids.length === 1 && !off(ids[0]!) ? ids[0] : undefined;
}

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
