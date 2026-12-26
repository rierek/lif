import type { ItemPatch } from '@/lib/live-store';

// The extra keys of the open item: the rows of the form from the stored values and the draft, what "Add key" offers and may create,
// and a list or map value as text. The server has the last word on names and values; its refusal shows above the form.

/** The stored extra keys of an item, as the server sends them: a text, a number, true or false, nothing, a list or a map. */
export type Extra = Readonly<Record<string, unknown>>;

/** The extra changes of a patch. */
export type ExtraOps = Pick<ItemPatch, 'setExtra' | 'unsetExtra'>;

export const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const isNested = (value: unknown): value is object => typeof value === 'object' && value !== null;

/** A stored scalar as its box shows it: nothing reads as empty, line breaks as a text area writes them. */
export const extraText = (value: unknown): string => (value === null ? '' : String(value).replace(/\r\n?/g, '\n'));

/** A list or a map as indented lines, one entry per line. */
export function nestedLines(value: unknown): string {
  const indented = (inner: unknown) => nestedLines(inner).replace(/\n/g, '\n  ');
  if (Array.isArray(value)) return value.length === 0 ? '[]' : value.map((entry) => `- ${indented(entry)}`).join('\n');
  if (!isNested(value)) return String(value);
  const entries = Object.entries(value).sort(([a], [b]) => byKey(a, b));
  if (entries.length === 0) return '{}';
  return entries.map(([key, inner]) => (isNested(inner) && Object.keys(inner).length > 0 ? `${key}:\n  ${indented(inner)}` : `${key}: ${indented(inner)}`)).join('\n');
}

export type ExtraRow =
  | {
      key: string;
      kind: 'value';
      /** The text of the box. */
      value: string;
      /** The text of the stored value; `undefined` for a key the item lacks. */
      stored: string | undefined;
      /** What a Save does that the person may not expect. */
      hint: string | null;
    }
  | { key: string; kind: 'nested'; lines: string }
  | { key: string; kind: 'removed'; stored: string | undefined };

export const EXTRA_HINTS = {
  unsaved: 'A key without a value is not saved.',
  empty: 'Saved as an empty value.',
  asText: 'Saved as text.',
  nested: 'Lists and nested values are edited in the file.',
  removed: 'Removed when you save.'
};

function hintOf(raw: unknown, stored: string | undefined, value: string): string | null {
  if (stored === undefined) return value === '' ? EXTRA_HINTS.unsaved : null;
  if (value === stored) return null;
  if (value === '') return EXTRA_HINTS.empty;
  return typeof raw === 'number' || typeof raw === 'boolean' ? EXTRA_HINTS.asText : null;
}

/**
 * The rows of the form: the stored keys sorted by name, then the new ones in the order they were added (`added`, and any the draft
 * sets), so nothing jumps while the person types.
 */
export function extraRows(stored: Extra, ops: ExtraOps, added: readonly string[]): ExtraRow[] {
  const set = new Map(ops.setExtra?.map(({ key, value }) => [key, value]));
  const unset = new Set(ops.unsetExtra);
  const fresh = new Set([...added, ...set.keys()].filter((key) => !Object.hasOwn(stored, key)));
  return [...Object.keys(stored).sort(byKey), ...fresh].map((key): ExtraRow => {
    const raw = stored[key];
    const known = Object.hasOwn(stored, key);
    const text = known && !isNested(raw) ? extraText(raw) : undefined;
    if (unset.has(key)) return { key, kind: 'removed', stored: text };
    if (isNested(raw)) return { key, kind: 'nested', lines: nestedLines(raw) };
    const value = set.get(key) ?? text ?? '';
    return { key, kind: 'value', value, stored: text, hint: hintOf(raw, text, value) };
  });
}

/** The stored keys after a write of `ops`, for values read before that write. */
export function applyExtra(stored: Extra, ops: ExtraOps): Extra {
  if (!ops.setExtra && !ops.unsetExtra) return stored;
  const out: Record<string, unknown> = { ...stored };
  for (const { key, value } of ops.setExtra ?? []) out[key] = value;
  for (const key of ops.unsetExtra ?? []) delete out[key];
  return out;
}

/** An entry of the "Add key" list: a key in use, or the offer to create the typed name. */
export type KeyOffer<T> = T | { name: string; create: true };

const folded = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * The keys "Add key" lists: those in use that the item does not carry and that hold the typed text, in the server's order. The list
 * itself offers to create a name no listed key has, ignoring case; a name that differs only in case or accents is offered here.
 */
export function keysToOffer<T extends { name: string }>(uses: readonly T[], carried: readonly string[], query: string): KeyOffer<T>[] {
  const typed = query.trim();
  const needle = typed.toLowerCase();
  const offered = uses.filter(({ name }) => !carried.includes(name) && name.toLowerCase().includes(needle));
  const lookalike = offered.some(({ name }) => folded(name) === folded(typed)) && !offered.some(({ name }) => name === typed);
  return lookalike && keyProblem(typed, carried) === null ? [...offered, { name: typed, create: true }] : offered;
}

// The front matter fields of an item (`reservedKeyFlags` in pkg/item): the server takes none of them as an extra key.
const FIELDS = ['title', 'status', 'type', 'priority', 'tags', 'created_at', 'updated_at', 'order', 'parent', 'blocking', 'blocked_by'];

/** Why the typed text is no new key of this item, or `null` when it may be created. */
export function keyProblem(text: string, carried: readonly string[]): string | null {
  if (carried.includes(text)) return `This item already has the key ${text}.`;
  if (FIELDS.includes(text)) return `${text} is a field of the item; pick another name.`;
  return /^[A-Za-z0-9_-]+$/.test(text) ? null : 'Letters, digits, "_" and "-" are allowed.';
}

/** The keys whose change the stored values already hold: both sides wrote the same. */
export function settledExtra(stored: Extra, ops: ExtraOps): string[] {
  return [
    ...(ops.setExtra ?? []).filter(({ key, value }) => typeof stored[key] === 'string' && extraText(stored[key]) === value).map(({ key }) => key),
    ...(ops.unsetExtra ?? []).filter((key) => !Object.hasOwn(stored, key))
  ];
}

/** The changed extra keys for the conflict banner, by name: the value on disk and the person's. */
export function extraDifferences(stored: Extra, ops: ExtraOps) {
  const shown = (value: unknown) => (isNested(value) ? nestedLines(value) : extraText(value));
  const changes: [string, string | null][] = [...(ops.setExtra?.map(({ key, value }): [string, string] => [key, value]) ?? []), ...(ops.unsetExtra?.map((key): [string, null] => [key, null]) ?? [])];
  return changes
    .sort(([a], [b]) => byKey(a, b))
    .flatMap(([key, value]) => {
      const known = Object.hasOwn(stored, key);
      const alike = value === null ? !known : known && shown(stored[key]) === value;
      // The same characters of another kind (the file holds a number, the person typed text): the banner says which is which.
      const otherKind = alike && value !== null && typeof stored[key] !== 'string';
      if (alike && !otherKind) return [];
      const disk = known ? shown(stored[key]) : 'Not set';
      return [{ key: `extra:${key}`, label: key, disk: otherKind ? `${disk} (${typeof stored[key]})` : disk, pending: otherKind ? `${value} (text)` : (value ?? 'Removed') }];
    });
}
