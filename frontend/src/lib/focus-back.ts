import { focusList } from '@/lib/use-return-focus';

/** The popup of a sheet, and the title it gives the focus to (`side-sheet.tsx`); the description has headings of its own. */
export const SHEET = '[data-swipe-direction]';
const TITLE = '[data-sheet-title]';

/** The focus is nowhere a person put it: on the body, on a sheet itself, or in a dialog on its way out. */
export function focusLost() {
  const at = document.activeElement;
  return !at || at === document.body || at.matches(SHEET) || at.closest('[role="dialog"][data-closed], [role="alertdialog"][data-closed]') !== null;
}

/** The focus on the page title, for where nothing else is left to take it. */
export function focusTitle(): void {
  const heading = document.querySelector<HTMLElement>('main h1');
  if (heading) heading.tabIndex = -1;
  heading?.focus();
}

/**
 * Call before the write, while `opener` is still in its sheet. `back` runs once the screen shows what the write did and moves the focus
 * only when it is lost: with `toButton` to the opener, or to the button of its name that the sheet drew anew for a row that came back;
 * else, with `drawer`, to the title of that sheet (of the sheet on top where it is gone), else to the list, else to the page title.
 */
export function focusReturn(opener: HTMLElement | null) {
  const sheet = opener?.closest(SHEET);
  const name = opener?.getAttribute('aria-label');
  // From a card of the Board the focus goes back to the card (`focusList`), never to the title of another item's drawer.
  const onBoard = !!opener?.closest('[data-board]');
  const open = () => (sheet?.isConnected && !sheet.matches('[data-closed]') ? sheet : undefined);
  const title = () => (onBoard ? undefined : (open()?.querySelector<HTMLElement>(TITLE) ?? [...document.querySelectorAll<HTMLElement>(TITLE)].at(-1)));
  const button = () => (opener?.isConnected ? opener : name ? open()?.querySelector<HTMLElement>(`button[aria-label="${CSS.escape(name)}"]`) : undefined);
  const back = (id: string, drawer: boolean, toButton = true) =>
    requestAnimationFrame(() => {
      if (!focusLost()) return;
      const target = (toButton ? button() : undefined) ?? (drawer ? title() : undefined);
      if (target) target.focus();
      // A page without a list: its title.
      else if (!focusList(id)) focusTitle();
    });
  return { title, back, onBoard };
}
