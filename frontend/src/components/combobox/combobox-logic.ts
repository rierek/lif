/** The text without case and accents, with the offsets that map a span of it back to the original. */
type Folded = { text: string; starts: number[]; ends: number[] }

/**
 * Folds `text` for comparison: lower case, accents removed (`é` matches `e`). Every folded unit keeps the span of the character it came
 * from, so a match found in the folded text can be cut out of the original (see `splitMatch`).
 */
function fold(text: string): Folded {
  const starts: number[] = []
  const ends: number[] = []
  let out = ""
  let at = 0
  for (const char of text) {
    const next = at + char.length
    const folded = char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    for (let i = 0; i < folded.length; i++) {
      starts.push(at)
      ends.push(next)
    }
    out += folded
    at = next
  }
  return { text: out, starts, ends }
}

/** `fold` without the offsets, for comparing only. */
const foldText = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** `label` cut into the part before the match of `query`, the match and the rest; no match gives the whole label as the first part. */
export function splitMatch(label: string, query: string): [before: string, match: string, after: string] {
  const needle = foldText(query.trim())
  if (needle === "") return [label, "", ""]
  const hay = fold(label)
  const at = hay.text.indexOf(needle)
  if (at < 0) return [label, "", ""]
  const from = hay.starts[at]
  const to = hay.ends[at + needle.length - 1]
  return [label.slice(0, from), label.slice(from, to), label.slice(to)]
}

export type ListingInput<T> = {
  /** The items to list: all items of a static list, or the answer of `loadItems`. */
  source: readonly T[]
  /** What the person typed. */
  query: string
  limit: number
  label: (item: T) => string
  /** A static list is filtered by the query; an answer of `loadItems` is already the match and stays as it is. */
  filter: boolean
  /** `onCreate` is set. */
  canCreate: boolean
  validateCreate?: (text: string) => string | null | undefined
}

export type Listing<T> = {
  /** The options to render, at most `limit` and the item with the exact label, wherever it lies. */
  shown: readonly T[]
  /** The matches that are not shown. */
  more: number
  /** The trimmed text to offer as new, or null. */
  create: string | null
  /** The message of `validateCreate` that takes the place of the create option, or null. */
  invalid: string | null
}

/** What the list shows for the typed text: the matches cut to `limit`, the exact match kept, and the create option or why there is none. */
export function listing<T>({ source, query, limit, label, filter, canCreate, validateCreate }: ListingInput<T>): Listing<T> {
  const text = query.trim()
  const needle = foldText(text)
  const matches = filter && needle !== "" ? source.filter((item) => foldText(label(item)).includes(needle)) : source
  const exact = needle === "" ? undefined : matches.find((item) => foldText(label(item)) === needle)
  const shown = matches.slice(0, limit)
  if (exact !== undefined && !shown.includes(exact)) shown.push(exact)
  let create: string | null = null
  let invalid: string | null = null
  if (canCreate && needle !== "" && exact === undefined) {
    invalid = validateCreate?.(text) || null
    if (invalid === null) create = text
  }
  return { shown, more: matches.length - shown.length, create, invalid }
}
