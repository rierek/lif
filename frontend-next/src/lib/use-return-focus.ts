import { useEffect, useRef } from 'react';
import { dialogOpen } from '@/lib/use-shortcuts';

const TABLE = '[role="grid"][aria-label="Items"]';
const SEARCH = 'input[aria-label="Search this list"]';

/** For each row that is about to leave the list: the row that takes the focus in its stead. */
const heirs = new Map<string, string>();

/** Call while the rows of `ids` are still there: the next row that stays takes their focus, else the one before. */
export function willLeave(ids: readonly string[]): void {
  const shown = [...document.querySelectorAll<HTMLElement>(`${TABLE} [data-id]`)].map((mark) => mark.dataset.id!);
  const stays = (id: string) => !ids.includes(id);
  for (const id of ids) {
    const at = shown.indexOf(id);
    if (at < 0) continue;
    const heir = shown.slice(at + 1).find(stays) ?? shown.slice(0, at).reverse().find(stays);
    if (heir) heirs.set(id, heir);
  }
}

/** What a board is asked to show: a card, or the first card of a column (else of the board). */
export type Reveal = string | { column: number };
export const BOARD_REVEAL = 'lif:board-reveal';
/** Has the board draw it, focus it and scroll it into view; `false`: no board is there, or it has no such card. */
export const reveal = (to: Reveal): boolean => !window.dispatchEvent(new CustomEvent(BOARD_REVEAL, { detail: to, cancelable: true }));

/** What tells one row of Start from another: an item can stand there twice, once more as the cause below another one. */
export const startRowKey = (row: Element | null | undefined): string | undefined => {
  const cause = row?.getAttribute('data-cause');
  return cause ? `cause:${cause}` : (row?.getAttribute('data-key') ?? undefined);
};

/** Start: the row that opened the item (`data-opened`), else a row of the item, else the first tab stop. */
function focusStart(start: HTMLElement, id: string | null): HTMLElement | null {
  const rows = [...start.querySelectorAll<HTMLElement>('[role="row"]')];
  const of = rows.filter((row) => row.dataset.key === id);
  const target = of.find((row) => startRowKey(row) === start.dataset.opened) ?? of[0] ?? rows.find((row) => row.tabIndex === 0);
  target?.focus();
  return target ?? null;
}

/**
 * Puts the focus on the row of item `id` in the list, else on its heir (`willLeave`), else on the grid's tab stop, else on the table,
 * else on the search box, and returns that element (`null`: none of them is there). In Waves and on the Board it goes to the card of
 * the item, else to the current card. A list hidden by the expanded sheet takes no focus.
 */
export function focusList(id: string | null): HTMLElement | null {
  const start = document.querySelector<HTMLElement>('[data-start-view]');
  if (start) return focusStart(start, id);
  const own = id ? document.querySelector<HTMLElement>(`[data-board-item="${CSS.escape(id)}"] [data-board-target]`) : null;
  // A card that stands outside the drawn part of the board.
  if (id && !own && reveal(id)) return document.activeElement as HTMLElement;
  // A phone shows one status: where its last card left, the pressed one of the strip stands for it.
  const onBoard =
    own ||
    document.querySelector<HTMLElement>('[data-board] [data-board-target][tabindex="0"]') ||
    document.querySelector<HTMLElement>('[data-board] [aria-pressed="true"]');
  if (onBoard) {
    onBoard.focus();
    // The browser leaves a card that is cut where it is.
    onBoard.closest('[data-board-key]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return onBoard;
  }
  const card = (id && document.querySelector<HTMLElement>(`[data-wave-card="${CSS.escape(id)}"]`)) || document.querySelector<HTMLElement>('[data-wave-card][tabindex="0"]');
  if (card) {
    // The canvas brings the card into view itself; a scroll of the browser would move the board under it.
    card.focus({ preventScroll: true });
    return card;
  }
  const table = document.querySelector<HTMLElement>(TABLE);
  const markOf = (of: string | null | undefined) => (of ? table?.querySelector(`[data-id="${CSS.escape(of)}"]`) : null);
  const mark = markOf(id) ?? markOf(id ? heirs.get(id) : null);
  let target = mark?.closest<HTMLElement>('tr') ?? table?.querySelector<HTMLElement>('tr[tabindex="0"]');
  if (!target && table) {
    table.tabIndex = -1; // a table takes the focus only by script
    target = table;
  }
  target ??= document.querySelector<HTMLElement>(SEARCH);
  target?.focus();
  return target ?? null;
}

/** A sheet lies over the list: a modal one or an expanded one, which mark themselves. A docked one stands beside it. */
export const covered = (): boolean => document.querySelector('[data-sheet-covers]:not([data-closed])') !== null;

/** How many frames a page that shows neither a list nor its title yet is waited for, about ten seconds. */
const LOAD_FRAMES = 600;

/** Whether the element is on screen or for screen readers: not in a part that is hidden while the next page loads. */
const drawn = (element: Element) => element.getClientRects().length > 0;
const firstDrawn = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).find(drawn);

/**
 * The focus goes to the cursor row of the list or tree, or the current card, of the view that opened, once it is there; after half
 * a second to what stands in its place: an empty list, the search field, else the page title. Returns how to give up, for a view
 * that is left before that. Only the last decision counts: `asked` is the turn of `endFocusMain` taken at the key press, where the
 * call comes later (`M`, `L` and `/` in a row).
 */
export function focusMain(asked = endFocusMain()): () => void {
  let left = false;
  const later = (run: () => void) =>
    requestAnimationFrame(() => {
      if (!left && asked === turn) run();
    });
  // A narrower list drops rows a moment after the navigation, and the view left behind stands until the next one has loaded: if the
  // focused row goes, the next cursor row takes over. Watched for two seconds, while the person leaves the focus where it was put.
  // `held`: where the focus was after the row was asked to take it. A row of the view left behind may refuse it, and the focus then
  // stays where it was, on the body or in a docked sheet.
  const stay = (row: HTMLElement, held: Element | null, tries: number, frames = 120) =>
    later(() => {
      const at = document.activeElement;
      if (at !== held && at !== document.body) return;
      if (!row.isConnected || !drawn(row)) return seek(tries - 1);
      if (frames > 0) stay(row, held, tries, frames - 1);
    });
  // A view whose code or data is still on its way (`LoadingNote`) is no reason to give up: those frames do not count, for ten seconds
  // at most. `waiting` is where the focus was when that wait began: a person who has moved it since keeps it.
  let frames = 600;
  let waiting: Element | null = null;
  const seek = (tries: number) =>
    later(() => {
      // While the palette is still there it keeps the focus to itself.
      if (dialogOpen(true) && tries > 0) return seek(tries - 1);
      if (frames > 0 && document.querySelector('main [data-loading]')) {
        frames--;
        waiting ??= document.activeElement;
        return seek(tries);
      }
      if (waiting && document.activeElement !== waiting && document.activeElement !== document.body) return;
      const row = firstDrawn('main :is([role="grid"], [role="treegrid"]) :is(tr, [role="row"])[tabindex="0"], main [data-wave-card][tabindex="0"], main [data-board-target][tabindex="0"]');
      if (row) {
        // Under a sheet the focus stays in it. The view that opened may dock it a few frames later.
        if (covered()) return tries > 0 ? seek(tries - 1) : undefined;
        row.focus();
        return stay(row, document.activeElement, tries);
      }
      if (tries > 0) return seek(tries - 1);
      const title = firstDrawn('main h1');
      // A page whose code is still on its way shows no title, and what was there before is hidden: it is waited for, while the
      // focus lies nowhere.
      if (!title && tries > -LOAD_FRAMES && document.activeElement === document.body) return seek(tries - 1);
      if (focusList(null) || !title) return;
      title.tabIndex = -1;
      title.focus();
    });
  seek(30);
  return () => {
    left = true;
  };
}

/** How often someone decided where the focus goes: a watch of an earlier decision ends. */
let turn = 0;

/** The person has decided anew where the focus goes; the watches before end. Returns the turn of this decision. */
export const endFocusMain = (): number => ++turn;

/**
 * At the close of the side sheet the focus returns to the row of the item that was open (`openId` turns null), looked up by the ID
 * in its title cell: the row is no longer selected, and a virtual list may have dropped the node. A row that is not rendered
 * (scrolled away, filtered out, no such item) gives the focus to the grid's tab stop, else to the table, else (no grid: the search
 * or a filter leaves no row) to the search box. A list hidden by the expanded sheet takes no focus: it waits until `held` ends,
 * after the exit of the sheet.
 */
export function useReturnFocus(openId: string | null, held: boolean): void {
  const open = useRef<string | null>(null);
  const left = useRef<string | null>(null);
  const later = useRef(false);
  const returnFocus = () => {
    const target = focusList(left.current);
    later.current = !!target && document.activeElement !== target;
  };
  useEffect(() => {
    if (!openId && open.current) {
      left.current = open.current;
      returnFocus();
    }
    open.current = openId;
  }, [openId]);
  useEffect(() => {
    if (!held && later.current) returnFocus();
  }, [held]);
}
