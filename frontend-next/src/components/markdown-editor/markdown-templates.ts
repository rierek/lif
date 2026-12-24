export type MarkdownTemplate = {
  id: string
  /** The name in the slash list. */
  label: string
  /** The Markdown to insert; `{{name}}` is a field the author fills in. */
  body: string
}

/** The three writes of the host: `onError` of the adapter tells which one failed. */
export type MarkdownTemplateOp = "create" | "update" | "remove"

/** What the host sends to create a template, and what it changes in one. */
export type MarkdownTemplateDraft = { label: string; body: string }

/**
 * The templates of one field, as the host holds them. `items` is controlled: after every write the host passes the new list, and the
 * editor stores nothing. Without `create`, `update` and `remove` the templates are read-only. Only `items` is read by the slash list.
 */
export type MarkdownTemplates = {
  items: readonly MarkdownTemplate[]
  /** Default "ready". */
  status?: "ready" | "loading" | "error"
  onRetry?: () => void
  create?: (draft: MarkdownTemplateDraft) => Promise<MarkdownTemplate>
  update?: (id: string, patch: MarkdownTemplateDraft) => Promise<MarkdownTemplate>
  remove?: (id: string) => Promise<void>
  onError?: (error: unknown, op: MarkdownTemplateOp) => void
}

/** The longest name of a field. A longer text between the braces is not a field and stays as it is. */
export const MAX_FIELD_NAME = 80

/** The most fields the form of one template asks for. Names beyond it get no field: `fillTemplate` leaves their `{{name}}` as written. */
export const MAX_TEMPLATE_FIELDS = 30

/**
 * How much longer than the body the filled text may grow, in characters. A body of 100 000 fields and a long value would otherwise
 * make a text of gigabytes. Past the budget `fillTemplate` leaves the remaining fields as written.
 */
export const MAX_FILL_GROWTH = 1_000_000

/**
 * Where a field that starts at `start` (`{{`) ends, as the index behind its `}}`, or -1 when there is none. A name holds no brace and
 * no line break, is not empty after trimming and is at most `MAX_FIELD_NAME` long, so one start costs at most 83 steps.
 */
function fieldEnd(body: string, start: number): number {
  const limit = Math.min(body.length, start + 2 + MAX_FIELD_NAME + 1)
  for (let at = start + 2; at < limit; at++) {
    const char = body.charCodeAt(at)
    if (char === 125 /* } */) return body.charCodeAt(at + 1) === 125 && body.slice(start + 2, at).trim() !== "" ? at + 2 : -1
    if (char === 123 /* { */ || char === 10 || char === 13) return -1
  }
  return -1
}

/** Calls `visit` for every field of `body` in order, with its trimmed name and its range. One pass: no start is read twice. */
function scan(body: string, visit: (name: string, from: number, to: number) => void): void {
  let start = body.indexOf("{{")
  while (start !== -1) {
    const end = fieldEnd(body, start)
    if (end === -1) {
      start = body.indexOf("{{", start + 1)
    } else {
      visit(body.slice(start + 2, end - 2).trim(), start, end)
      start = body.indexOf("{{", end)
    }
  }
}

/** The distinct names between `{{` and `}}`, trimmed, in order of first occurrence. */
export function templateFields(body: string): string[] {
  const names = new Set<string>()
  scan(body, (name) => names.add(name))
  return [...names]
}

/**
 * `body` with every field whose name `values` holds replaced by its value. Every other text stays: a field without a value keeps its
 * `{{name}}` as written. A value goes in as text and is never read again, so a value that holds `{{x}}` stays literal. Names are
 * trimmed before the look-up; `values` is a `Map` because `constructor` and `__proto__` are valid names.
 */
export function fillTemplate(body: string, values: ReadonlyMap<string, string>): string {
  const parts: string[] = []
  let copied = 0
  let growth = 0
  scan(body, (name, from, to) => {
    const value = values.get(name)
    if (value === undefined) return
    const next = growth + value.length - (to - from)
    if (next > MAX_FILL_GROWTH) return
    growth = next
    parts.push(body.slice(copied, from), value)
    copied = to
  })
  parts.push(body.slice(copied))
  return parts.join("")
}

/** Today as `YYYY-MM-DD` in the time zone of the user. */
export function isoDate(day: Date): string {
  const pad = (value: number, size = 2) => String(value).padStart(size, "0")
  return `${pad(day.getFullYear(), 4)}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}

/**
 * The first values of the form: `date` is today and `selection` is the selected text, as one line (a text field holds no line break),
 * every other name is empty. At most `MAX_TEMPLATE_FIELDS` names get a field.
 */
export function templateDefaults(names: readonly string[], selection: string, today: Date = new Date()): Map<string, string> {
  const values = new Map<string, string>()
  for (const name of names.slice(0, MAX_TEMPLATE_FIELDS)) {
    values.set(name, name === "date" ? isoDate(today) : name === "selection" ? selection.replace(/[\r\n]+/g, " ") : "")
  }
  return values
}

/** The longest name a template is saved under, in characters. The name field takes no more, and a selection is cut to it for the first proposal. */
export const MAX_LABEL = 120

/** How much of a name the list draws and filters by. A name of a host may be any length; the list shows the start of it. */
export const LIST_LABEL_BUDGET = 200

/** How much of the first line of a body the list draws. */
export const FIRST_LINE_BUDGET = 120

/** How much of the start of a body is looked at for the first line: a body of megabytes costs the list no more than a short one. */
const FIRST_LINE_SCAN = 2000

/** How much of a body the preview draws. The rest is cut, and the view says so. */
export const PREVIEW_BUDGET = 20_000

/** Whether the body holds a line break, so it is a block and goes where a block goes. */
export function hasLineBreak(body: string): boolean {
  return /[\r\n]/.test(body)
}

/** `text` cut to `budget` characters with an ellipsis behind it, never inside a pair of surrogates. A shorter text stays as it is. */
export function cutText(text: string, budget: number): string {
  if (text.length <= budget) return text
  let end = budget
  const last = text.charCodeAt(end - 1)
  if (last >= 0xd800 && last <= 0xdbff) end--
  return `${text.slice(0, end).trimEnd()}…`
}

/** A name cut to `MAX_LABEL` characters, without a mark and never inside a pair of surrogates: the name that the field of the dialog can hold. */
export function fitLabel(label: string): string {
  if (label.length <= MAX_LABEL) return label
  const last = label.charCodeAt(MAX_LABEL - 1)
  return label.slice(0, last >= 0xd800 && last <= 0xdbff ? MAX_LABEL - 1 : MAX_LABEL)
}

/** The first line of `text` with a word in it, on one line with its white space reduced to single spaces, and whether `text` goes on after it. */
function firstWords(text: string): { line: string; more: boolean } {
  const head = text.slice(0, FIRST_LINE_SCAN)
  const lines = head.split(/\r\n|\r|\n/)
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!.trim().replace(/\s+/g, " ")
    if (line) return { line, more: index < lines.length - 1 || head.length < text.length }
  }
  return { line: "", more: false }
}

/** The first line of a body for the list, cut to `budget`: a line that goes on in the body, or is cut, ends with an ellipsis. */
export function firstLine(body: string, budget = FIRST_LINE_BUDGET): string {
  const { line, more } = firstWords(body)
  const cut = cutText(line, budget)
  return more && cut === line && line ? `${line} …` : cut
}

/** A block mark in front of the first line of a selection: a heading, a quote, a list or a task marker. */
const BLOCK_MARK = /^(?:>\s*)*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)?/

/** The first proposal for the name of a template made from a selection: its first line without a block mark, at most `MAX_LABEL` long. */
export function nameFromSelection(selection: string): string {
  const { line } = firstWords(selection)
  return cutText(line.replace(BLOCK_MARK, ""), MAX_LABEL)
}

/** The templates whose name holds `query`, ignoring case and the white space at the edges of the query; the same array for an empty query. */
export function filterTemplates<T extends { label: string }>(items: readonly T[], query: string): readonly T[] {
  const wanted = query.trim().toLowerCase()
  if (!wanted) return items
  return items.filter((item) => item.label.slice(0, LIST_LABEL_BUDGET).toLowerCase().includes(wanted))
}
