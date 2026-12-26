import { CORE_INTERACTIONS } from './interaction-core';

/**
 * The context menu (`beans-zdrg`): it is the menu of the ⋯ button of a row, card or column head, opened at another point. So the
 * entries, their refusals and the way the focus comes back are the same by construction. A menu button carries `data-row-menu`.
 */

/** How a menu was asked for: at the pointer, or by a key, where it stands at its button. Either way it says what it acts on. */
export interface MenuAt {
  point?: { x: number; y: number };
}

let parts: () => readonly Promise<unknown>[] = () => [];

/** The page says how to put in place what the entries of a row menu open: the edit form and the dialogs (`lazyPart.place`). */
export const setMenuParts = (place: () => readonly Promise<unknown>[]): void => void (parts = place);

/** A menu waits this long at most for them: code that hangs must not keep it shut. */
const WAIT_MS = 500;

/**
 * A menu waits for what its entries open before it opens: a form or dialog then draws at its first pick, and typed letters reach
 * it, not the page. It goes on with how each part ended once all have loaded or failed, and with nothing when one hangs.
 */
export const awaitMenuParts = (loads: readonly Promise<unknown>[]): Promise<readonly PromiseSettledResult<unknown>[]> =>
  new Promise((done) => {
    setTimeout(done, WAIT_MS, []);
    void Promise.allSettled(loads).then(done);
  });

/** The wait of a row menu. A part that did not load says so where it stands. */
export const placeMenuParts = () => awaitMenuParts(parts());

let asked: MenuAt | undefined;

/** Read by the button's own press: how this menu was asked for, `undefined` for a plain press. */
export const takeMenuAt = (): MenuAt | undefined => {
  const at = asked;
  asked = undefined;
  return at;
};

/** A card, a row (not the header row of a tree, which takes no focus) or a column head. */
const HOSTS = 'tr[tabindex], th, [role="row"][tabindex], [role="columnheader"], [data-board-key]';
/** Where the browser's own menu has more to offer: a link, a field, a picture. */
const BROWSER_OWN = 'a[href], input:not([type="checkbox"]), textarea, [contenteditable="true"], img';

const menuButton = (from: Element): HTMLElement | null =>
  from.closest<HTMLElement>('[data-row-menu]') ?? from.closest(HOSTS)?.querySelector<HTMLElement>('[data-row-menu]') ?? null;

function openMenu(button: HTMLElement, point?: MenuAt['point']) {
  // A press on the button of an open menu would close it.
  if (button.ariaExpanded === 'true') return;
  asked = { point };
  button.click();
  asked = undefined;
}

const menuKeys: readonly string[] = CORE_INTERACTIONS.find((entry) => entry.id === 'item.menu')!.keys!;

/** One listener for the page: right click, `Shift+F10` and the menu key. Returns how to stop. */
export function listenForItemMenu(): () => void {
  // What the last press was: a held finger or pen keeps the browser's menu (D139: no long press of our own).
  let touch = false;
  // Text that was selected under the pointer before the press; macOS selects a word on a right click by itself.
  let selected = false;
  // Between the press and the release of a menu key: Linux sends a `contextmenu` for it too.
  let keyed = false;

  const down = (event: PointerEvent) => {
    keyed = false;
    touch = event.pointerType === 'touch' || event.pointerType === 'pen';
    const selection = window.getSelection();
    selected = !!selection && !selection.isCollapsed && selection.containsNode(event.target as Node, true);
  };
  const menu = (event: MouseEvent) => {
    const at = event.target as Element;
    const button = menuButton(at);
    // Ours already: the key sent this event too, or the menu is open.
    if (keyed || at.closest('[role="menu"]') || button?.ariaExpanded === 'true') return event.preventDefault();
    if (!button || event.shiftKey || touch || selected || at.closest(BROWSER_OWN)) return;
    event.preventDefault();
    // While a card is dragged no menu opens.
    if (document.querySelector('[data-lifted]')) return;
    window.getSelection()?.removeAllRanges();
    // Without a place (a key sends the event so) the menu stands at its button.
    openMenu(button, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : undefined);
  };
  const key = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !menuKeys.includes(event.shiftKey ? `Shift+${event.key}` : event.key)) return;
    const at = event.target as Element;
    const button = menuButton(at);
    if (!button && !at.closest('[role="menu"]')) return;
    event.preventDefault();
    keyed = true;
    if (button) openMenu(button);
  };
  const up = () => (keyed = false);

  document.addEventListener('pointerdown', down, true);
  document.addEventListener('contextmenu', menu);
  document.addEventListener('keydown', key);
  document.addEventListener('keyup', up);
  return () => {
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('contextmenu', menu);
    document.removeEventListener('keydown', key);
    document.removeEventListener('keyup', up);
  };
}
