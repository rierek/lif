import { interactionLabel } from './interaction-core';

const searchName = () => interactionLabel('app.search');

/**
 * Puts the focus on the search field of the shown list, opening it first where the compact bar holds it behind its button. `false`:
 * the page has none, or the bulk bar or (`covered`) the sheet of a phone lies over it.
 */
export function focusSearch(covered = false): boolean {
  if (covered || document.querySelector('[data-slot="row-cover"]')) return false;
  const field = document.querySelector<HTMLElement>(`input[aria-label="${searchName()}"]`);
  if (field?.checkVisibility()) {
    field.focus();
    return true;
  }
  const button = document.querySelector<HTMLElement>(`button[aria-label="${searchName()}"]`);
  button?.click();
  return button !== null;
}

/** `Enter` in the search field: the focus goes to the first row or card of the list, if there is one. */
export function enterRows(event: { key: string; target: EventTarget; nativeEvent: { isComposing: boolean }; preventDefault: () => void }): void {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(event.target as Element).matches(`input[aria-label="${searchName()}"]`)) return;
  const first = document.querySelector<HTMLElement>(
    'main :is([role="grid"], [role="treegrid"]) :is(tbody > tr[aria-rowindex], [role="row"][tabindex]), main [data-board-target], main [data-wave-card]'
  );
  if (!first) return;
  event.preventDefault();
  first.focus();
}
