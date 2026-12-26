// Move and hide from a column menu: where the focus and the words go after it, the same for every view with column heads.
import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * After a move the focus is on the head of the moved column, in view, and its new place is said; after a hide it is on the next head,
 * else the one before. `ids` are the shown columns in order; a head inside `box` carries `data-column-head`.
 */
export function useColumnHeads(
  box: RefObject<HTMLElement | null>,
  ids: readonly string[],
  titleOf: (id: string) => string,
  onMove: ((id: string, step: 1 | -1) => void) | undefined,
  onHide: (id: string) => void
) {
  const [said, setSaid] = useState('');
  const next = useRef<string>(undefined);
  const key = ids.join('\n');
  useEffect(() => {
    const id = next.current;
    if (id === undefined) return;
    next.current = undefined;
    // After the closed menu has given the focus back to its head.
    requestAnimationFrame(() => {
      const head = box.current?.querySelector<HTMLElement>(`[data-column-head="${CSS.escape(id)}"]`);
      head?.focus();
      head?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }, [key, box]);
  return {
    said,
    setSaid,
    move: (id: string, step: 1 | -1) => {
      next.current = id;
      setSaid(`${titleOf(id)} is now column ${ids.indexOf(id) + step + 1} of ${ids.length}.`);
      onMove?.(id, step);
    },
    /** Returns the column that takes the place. */
    hide: (id: string) => {
      const other = ids[ids.indexOf(id) + 1] ?? ids[ids.indexOf(id) - 1];
      next.current = other;
      onHide(id);
      return other;
    }
  };
}
