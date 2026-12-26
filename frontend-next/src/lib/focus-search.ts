import { interactionLabel } from './interaction-core';
import { covered, endFocusMain, reveal } from './use-return-focus';

const searchName = () => interactionLabel('app.search');

/**
 * Puts the focus on the search field of the shown list, opening it first where the compact bar holds it behind its button. `false`:
 * the page has none, or the bulk bar or a sheet lies over it.
 */
export function focusSearch(): boolean {
  if (covered() || document.querySelector('[data-slot="row-cover"]')) return false;
  const field = document.querySelector<HTMLElement>(`input[aria-label="${searchName()}"]`);
  const shown = field?.checkVisibility() ? field : document.querySelector<HTMLElement>(`button[aria-label="${searchName()}"]`);
  if (!shown) return false;
  // `M` or `L` just before would still bring the focus to a row.
  endFocusMain();
  if (shown === field) field.focus();
  else shown.click();
  return true;
}

export const isSearchField = (element: Element | null): boolean => !!element?.matches(`input[aria-label="${searchName()}"]`);

/** The `Enter` of the search field; the one that ends an IME composition is none (Safari says so by the key code alone). */
export const isSearchEnter = (event: { key: string; target: EventTarget; nativeEvent: { isComposing: boolean; keyCode: number } }): boolean =>
  event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229 && isSearchField(event.target as Element);

/** The focus goes to the first row or card of the list, if there is one. */
export function focusFirstRow(): void {
  // A board draws what is in sight: it brings its first card itself.
  if (reveal({ column: 0 })) return;
  const first = document.querySelector<HTMLElement>(
    'main :is([role="grid"], [role="treegrid"]) :is(tbody > tr[aria-rowindex], [role="row"][tabindex]), main [data-board-target], main [data-wave-card]'
  );
  first?.focus();
  // A virtual table draws a window of its rows: `Home` goes to the first of the list, not the first drawn one.
  if (first?.matches('tbody > tr')) first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
}
