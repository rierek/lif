// The look of every overlay menu and popover (surface S1, owner pick 2026-12-20, beans-hpul): one quiet step above the page (`shell`),
// a hairline border, the small shadow, compact 14 px rows, a brand tint for the hover and the keyboard highlight, and an inset search
// field. The parts that open an overlay (DropdownMenu, MenuPopup, the filter and sort popovers) take their classes from here, so one
// change restyles all of them. No new token: the tones come from the surface ladder and the brand tint of `fek-theme.css`.

/** The panel: tone, border, shadow, padding and the body text size. The caller adds the size and the scroll. */
export const MENU_SURFACE = 'rounded-md border border-border bg-shell p-1 text-sm text-text shadow-sm outline-none';

/**
 * One row: an item of a menu (Base UI sets `data-highlighted`) or a button of a popover. Icon, label, count and chevron sit in one
 * line; a label that wraps keeps room to the next row, a row of one line keeps the control height.
 */
export const MENU_ROW =
  'flex min-h-(--control-height) w-full cursor-default items-center gap-2 rounded-sm px-2 py-1 text-left text-sm text-text outline-none select-none hover:bg-brand-soft focus-visible:bg-brand-soft data-highlighted:bg-brand-soft data-disabled:text-text-faint';

/** The count or active marker at the end of a row. */
export const MENU_MARKER = 'text-xs font-semibold text-brand tabular-nums';

/** The name of a group of rows. */
export const MENU_HEADING = 'px-2 pt-1 pb-0.5 text-xs text-text-dim';

/** The wrapper of a search field: inset on the `group` tone, no frame. The field inside takes `MENU_FIELD_INPUT`. */
export const MENU_FIELD =
  'flex min-h-(--control-height) items-center gap-2 rounded-sm bg-group px-2 text-text-dim focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-focus-ring';
export const MENU_FIELD_INPUT = 'min-w-0 flex-1 bg-transparent py-1 text-sm text-text placeholder:text-text-dim focus-visible:outline-none';

/** The last row of a panel (a reset or an add action), under a hairline. */
export const MENU_FOOTER = 'mt-0.5 flex border-t border-border pt-0.5';

/** A key as it is printed in a menu or a hint; no touch screen shows one. */
export const MENU_KEY = 'min-w-5 shrink-0 rounded-sm border border-border-strong px-1 text-center font-mono text-xs text-text-muted pointer-coarse:hidden';

/**
 * The backdrop of a menu on touch: it lies above a drawer (the one of Base UI does not), so a tap outside the menu only closes it
 * and does not reach the row under the finger. A mouse keeps the one of Base UI, with its hole for the trigger.
 */
export const MENU_TOUCH_BACKDROP = 'fixed inset-0 z-50 hidden pointer-coarse:block';
