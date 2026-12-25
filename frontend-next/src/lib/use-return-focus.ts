import { useEffect, useRef } from 'react';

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

/**
 * Puts the focus on the row of item `id` in the list, else on its heir (`willLeave`), else on the grid's tab stop, else on the table, else on the search box, and
 * returns that element (`null`: none of them is there). In Waves it goes to the card of the item, else to the current card. A list
 * hidden by the expanded sheet takes no focus.
 */
export function focusList(id: string | null): HTMLElement | null {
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
