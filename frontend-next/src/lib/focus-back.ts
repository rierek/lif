import { focusList } from '@/lib/use-return-focus';

/** The popup of a sheet, and the title it gives the focus to (`side-sheet.tsx`); the description has headings of its own. */
const SHEET = '[data-swipe-direction]';
const TITLE = '[data-sheet-title]';

/** The focus is nowhere a person put it: on the body, on a sheet itself, or in a dialog on its way out. */
function lost() {
  const at = document.activeElement;
  return !at || at === document.body || at.matches(SHEET) || at.closest('[role="dialog"][data-closed], [role="alertdialog"][data-closed]') !== null;
}

/**
 * Call before the write, while `opener` is still in its sheet. `back` runs once the screen shows what the write did and moves the focus
 * only when it is lost: to `to` (the opener), else, with `drawer`, to the title of the opener's sheet (of the sheet on top where that
 * one is gone), else to the list.
 */
export function focusReturn(opener: HTMLElement | null) {
  const sheet = opener?.closest(SHEET);
  const title = () =>
    sheet?.isConnected && !sheet.matches('[data-closed]') ? sheet.querySelector<HTMLElement>(TITLE) : [...document.querySelectorAll<HTMLElement>(TITLE)].at(-1);
  const back = (id: string, drawer: boolean, to = opener) =>
    requestAnimationFrame(() => {
      if (!lost()) return;
      const target = to?.isConnected ? to : drawer ? title() : undefined;
      if (target) target.focus();
      else focusList(id);
    });
  return { title, back };
}
