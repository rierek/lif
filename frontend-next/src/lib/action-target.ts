import { readSelection } from './bulk-selection';
import { targetOf, type ActionTarget } from './interactions';

/** The item an action by key or palette acts on, by where the focus was (the five steps of the interaction map). */
export function targetAt(from: Element | null, open: readonly string[] | undefined, rows: ReadonlyMap<string, unknown>): ActionTarget {
  const top = open?.at(-1) ?? null;
  const row = from?.closest('[role="grid"] tr, [role="treegrid"] [role="row"]');
  const at = row?.querySelector('[data-id]')?.getAttribute('data-id') ?? row?.getAttribute('data-key');
  const checked = new Set(readSelection()?.rows.map((row) => row.id));
  return targetOf({
    drawerFocus: from?.closest('[data-swipe-direction]') ? top : null,
    checked,
    rowFocus: at && rows.has(at) ? at : null,
    drawer: top
  });
}
