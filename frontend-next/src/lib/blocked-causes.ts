// Which blocked items Start lists, and what each one waits for. The blocked rule itself is the server's (`isBlocked`,
// `activeBlockers`); this only says which of the answered items stand for themselves and which wait through an ancestor.
import type { Row } from '@/lib/live-store';

/** One item of the server's answer: everything blocked and not finished, each with what keeps it blocked, its ancestors' blockers included. */
export interface BlockedItem {
  id: string;
  activeBlockers: readonly { id: string }[];
}

export interface BlockedEntry {
  id: string;
  /** The blockers the line names: the first one, then the others behind "+N". */
  blockers: readonly string[];
  /** The blocked items below it. */
  below: number;
}

/**
 * The listed items, in the order of the answer: those with a blocker of their own (in either link direction), and those that wait
 * through an ancestor the answer lacks. An item the store does not hold is left out. A listed item counts the blocked ones below it.
 */
export function blockedEntries(answer: readonly BlockedItem[], rows: ReadonlyMap<string, Row>): BlockedEntry[] {
  const answered = new Set(answer.map((item) => item.id));
  const ancestors = (id: string): string[] => {
    const found: string[] = [];
    // A parent cycle in the files must not hang the page.
    for (let at = rows.get(id)?.parentId; at && at !== id && !found.includes(at); at = rows.get(at)?.parentId) found.push(at);
    return found;
  };
  const listed = new Map<string, BlockedEntry>();
  const hidden: string[] = [];
  for (const { id, activeBlockers } of answer) {
    const row = rows.get(id);
    if (!row) continue;
    const own = activeBlockers.filter((b) => row.blockedByIds.includes(b.id) || rows.get(b.id)?.blockingIds.includes(id));
    if (own.length === 0 && ancestors(id).some((at) => answered.has(at))) hidden.push(id);
    else listed.set(id, { id, blockers: (own.length > 0 ? own : activeBlockers).map((b) => b.id), below: 0 });
  }
  for (const id of [...listed.keys(), ...hidden]) {
    for (const at of ancestors(id)) {
      const entry = listed.get(at);
      if (entry) entry.below++;
    }
  }
  return [...listed.values()];
}
