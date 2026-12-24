import type { ItemPatch } from '@/lib/live-store';

/** The add and remove lists of a patch: a later change of one list cancels the earlier opposite one. */
const LISTS = [
  ['addTags', 'removeTags'],
  ['addBlocking', 'removeBlocking'],
  ['addBlockedBy', 'removeBlockedBy']
] as const;

export type ListKey = (typeof LISTS)[number][number];
// The extra keys are merged by key, not as a list.
const LIST_KEYS = new Set<string>([...LISTS.flat(), 'setExtra', 'unsetExtra']);

export const without = (list: readonly string[] | null | undefined, drop: readonly string[] | null | undefined) =>
  (list ?? []).filter((v) => !(drop ?? []).includes(v));

/**
 * The patch that has the effect of `a`, then `b`. A later scalar wins. The add and remove lists add up, and a value that one
 * list adds and the other removes is in neither: a tag added and then removed is no change, and neither is a tag removed and added again.
 * Of an extra key the later change wins, so a set cancels a removal and the other way round.
 */
export function mergePatch(a: ItemPatch, b: ItemPatch): ItemPatch {
  const out: Record<string, unknown> = {};
  for (const source of [a, b]) {
    for (const [key, value] of Object.entries(source)) {
      if (value !== undefined && !LIST_KEYS.has(key)) out[key] = value;
    }
  }
  for (const [add, remove] of LISTS) {
    const merged = {
      [add]: [...without(a[add], b[remove]), ...without(b[add], a[remove]).filter((v) => !(a[add] ?? []).includes(v))],
      [remove]: [...without(a[remove], b[add]), ...without(b[remove], a[add]).filter((v) => !(a[remove] ?? []).includes(v))]
    } as Record<ListKey, string[]>;
    for (const key of [add, remove]) if (merged[key].length > 0) out[key] = merged[key];
  }
  return withExtra(out as ItemPatch, extraChanges(a, b));
}

/** The change of each extra key, the later patch winning; `null` removes the key. */
function extraChanges(...patches: ItemPatch[]) {
  const changes = new Map<string, string | null>();
  for (const patch of patches) {
    for (const { key, value } of patch.setExtra ?? []) changes.set(key, value);
    for (const key of patch.unsetExtra ?? []) changes.set(key, null);
  }
  return changes;
}

/** `patch` with `changes` as its extra changes; a list with nothing in it is left out. */
function withExtra(patch: ItemPatch, changes: ReadonlyMap<string, string | null>): ItemPatch {
  const { setExtra: _set, unsetExtra: _unset, ...rest } = patch;
  const set = [...changes].flatMap(([key, value]) => (value === null ? [] : [{ key, value }]));
  const unset = [...changes].flatMap(([key, value]) => (value === null ? [key] : []));
  return { ...rest, ...(set.length > 0 && { setExtra: set }), ...(unset.length > 0 && { unsetExtra: unset }) };
}

/** `patch` without any change of the extra key `key`. */
export function withoutExtraKey(patch: ItemPatch, key: string): ItemPatch {
  const changes = extraChanges(patch);
  changes.delete(key);
  return withExtra(patch, changes);
}
