import { readSelection } from './bulk-selection';
import { targetOf, type ActionTarget } from './interactions';
import { itemAt } from './show-waves';

/** The item an action by key or palette acts on, by where the focus was (the five steps of the interaction map). */
export function targetAt(from: Element | null, open: readonly string[] | undefined, rows: ReadonlyMap<string, unknown>): ActionTarget {
  const top = open?.at(-1) ?? null;
  const at = itemAt(from);
  const checked = new Set(readSelection()?.rows.map((row) => row.id));
  return targetOf({
    drawerFocus: from?.closest('[data-swipe-direction]') ? top : null,
    checked,
    // A card of an archived child is not in the store: it is on the board all the same. So is a row of the Archive view, which marks itself.
    rowFocus: at && (rows.has(at) || from?.closest('[data-wave-card], [data-archive-view]')) ? at : null,
    drawer: top
  });
}
