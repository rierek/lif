import { useEffect, useRef, type KeyboardEvent } from 'react';

/** What the keys need of a row of the tree. */
export interface TreeKeyRow {
  key: string;
  depth: number;
  /** It can be folded. */
  container: boolean;
  open: boolean;
}

/**
 * The keys of a tree grid, for the handler and for the help, so the two cannot differ. Enter and Space belong to the row itself
 * (GridRow `onOpen`); the rest the handler below takes.
 */
export const TREE_KEYS: readonly { keys: readonly string[]; action: string }[] = [
  { keys: ['j', '↓'], action: 'Move down' },
  { keys: ['k', '↑'], action: 'Move up' },
  { keys: ['l', '→'], action: 'Unfold; on an open row, go to its first row' },
  { keys: ['h', '←'], action: 'Fold; on a folded row, go to its parent' },
  { keys: ['Enter', 'Space'], action: 'Open the item; on a group, fold it' },
  { keys: ['g', 'Home'], action: 'Go to the first row' },
  { keys: ['G', 'End'], action: 'Go to the last row' },
  { keys: ['PageUp', 'PageDown'], action: 'Move ten rows' },
  { keys: ['Esc'], action: 'Clear the search, else close the item' },
  { keys: ['?'], action: 'This help' }
];

const NAV = new Set(['j', 'k', 'h', 'l', 'g', 'G', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

export interface TreeKeyDeps<R extends TreeKeyRow> {
  rows: readonly R[];
  /** The row that holds the cursor (the tab stop). */
  current: string | null;
  /** A filter decides what is open: h does not fold, it goes to the parent. */
  locked: boolean;
  /** Put the cursor on a row and focus it. */
  moveTo: (key: string) => void;
  setOpen: (row: R, open: boolean) => void;
  /** Escape: returns true when it did something (cleared the search, closed the item). */
  escape: () => boolean;
  /** `?` from anywhere on the page. */
  help: () => void;
}

/**
 * The keyboard of a tree grid: j k h l g G, the arrows, Home, End and the page keys move and fold the cursor row; Escape clears or
 * closes; `?` opens the help from anywhere on the page, and a move key while nothing has focus brings the cursor row into focus.
 * Returns the handler for the grid's `onKeyDown`; the rows carry their key in `data-key`.
 */
export function useTreeKeys<R extends TreeKeyRow>(deps: TreeKeyDeps<R>) {
  const live = useRef(deps);
  live.current = deps;

  const onKey = (key: string, rowKey: string): boolean => {
    const d = live.current;
    const i = d.rows.findIndex((r) => r.key === rowKey);
    const r = d.rows[i];
    if (!r) return false;
    const go = (j: number) => {
      const target = d.rows[Math.max(0, Math.min(d.rows.length - 1, j))];
      if (target) d.moveTo(target.key);
    };
    const parent = () => {
      for (let j = i - 1; j >= 0; j--) if (d.rows[j]!.depth < r.depth) return j;
      return undefined;
    };
    switch (key) {
      case 'j':
      case 'ArrowDown':
        go(i + 1);
        break;
      case 'k':
      case 'ArrowUp':
        go(i - 1);
        break;
      case 'g':
      case 'Home':
        go(0);
        break;
      case 'G':
      case 'End':
        go(d.rows.length - 1);
        break;
      case 'PageDown':
        go(i + 10);
        break;
      case 'PageUp':
        go(i - 10);
        break;
      case 'l':
      case 'ArrowRight':
        if (r.container && !r.open) d.setOpen(r, true);
        else if (r.container && r.open && d.rows[i + 1]) go(i + 1);
        break;
      case 'h':
      case 'ArrowLeft': {
        const up = parent();
        if (r.container && r.open && !d.locked) d.setOpen(r, false);
        else if (up !== undefined) go(up);
        break;
      }
      case 'Escape':
        return d.escape();
      default:
        return false;
    }
    return true;
  };

  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent) => {
      const d = live.current;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName) || target.isContentEditable) return;
      if (event.key === '?') {
        event.preventDefault();
        d.help();
      } else if ((target === document.body || target === document.documentElement) && NAV.has(event.key) && d.current) {
        // Nothing has focus: the key moves from the cursor row.
        if (onKey(event.key, d.current)) event.preventDefault();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `live` carries the current deps; `onKey` only reads it
  }, []);

  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-key]');
    if (row?.dataset.key && onKey(event.key, row.dataset.key)) event.preventDefault();
  };
}
