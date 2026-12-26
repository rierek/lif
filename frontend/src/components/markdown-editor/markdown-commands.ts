import { markdownKeymap } from "@codemirror/lang-markdown"
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language"
import { EditorSelection, Prec, type EditorState, type Extension, type Line, type SelectionRange, type Transaction, type TransactionSpec } from "@codemirror/state"
import { EditorView, keymap } from "@codemirror/view"
import type { SyntaxNode, Tree } from "@lezer/common"

import { isAllowedHref, linkTarget } from "@/components/markdown/markdown"

/**
 * The commands of the editor: the inline marks, the line prefixes of headings, lists and quotes, links, blocks, the hotkeys and the list
 * Tab of the note field this editor replaces, and the escaping of link and image text. A command takes `{ state, dispatch }`, so it runs
 * on a view and on a bare state alike, and it refuses a read-only state.
 */

/** A command that needs a state and a way to dispatch, so a view and a bare state both run it. */
export type StateCommand = (target: { state: EditorState; dispatch: (transaction: Transaction) => void }) => boolean

const TASK_LINE = /^(\s*)- \[([ xX])\] /
const LIST_LINE = /^(\s*)([-*+]|\d+[.)])(\s)/

/** The syntax tree of the whole document, parsed now when that takes no longer than a moment, else as far as it is. */
export const treeOf = (state: EditorState): Tree => ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state)

// ---- Inline marks -------------------------------------------------------------------------------------------------------------

type InlineMark = {
  /** The node the marks make, and the name of its two marks. */
  node: string
  mark: string
  /** The text in front of the content and behind it. It depends on the content: code with a backtick in it needs a longer fence. */
  delimiters: (text: string) => [string, string]
}

const same = (delimiter: string) => (): [string, string] => [delimiter, delimiter]

/** The fence of inline code: one backtick more than the longest run in the text, and a space inside when the text starts or ends with one. */
function codeDelimiters(text: string): [string, string] {
  let longest = 0
  for (const run of text.matchAll(/`+/g)) longest = Math.max(longest, run[0].length)
  const fence = "`".repeat(longest + 1)
  return text.startsWith("`") || text.endsWith("`") ? [`${fence} `, ` ${fence}`] : [fence, fence]
}

const BOLD: InlineMark = { node: "StrongEmphasis", mark: "EmphasisMark", delimiters: same("**") }
const ITALIC: InlineMark = { node: "Emphasis", mark: "EmphasisMark", delimiters: same("*") }
const STRIKETHROUGH: InlineMark = { node: "Strikethrough", mark: "StrikethroughMark", delimiters: same("~~") }
const HIGHLIGHT: InlineMark = { node: "Highlight", mark: "HighlightMark", delimiters: same("==") }
const INLINE_CODE: InlineMark = { node: "InlineCode", mark: "CodeMark", delimiters: codeDelimiters }

/** The node of `name` that holds the whole range, innermost first. */
function enclosing(tree: Tree, range: SelectionRange, name: string): SyntaxNode | null {
  for (let node: SyntaxNode | null = tree.resolveInner(range.from, 1); node; node = node.parent) {
    if (node.name === name && node.from <= range.from && node.to >= range.to) return node
  }
  return null
}

/** Whether the main selection lies in text with the mark. */
const inMark =
  (mark: InlineMark) =>
  (state: EditorState): boolean =>
    enclosing(treeOf(state), state.selection.main, mark.node) !== null

/**
 * Switches a mark on the selection: text without the mark gets it, and text inside the mark loses its two marks. An empty selection
 * between two empty marks removes them, and elsewhere it gets the two marks with the caret between them. The text stays selected.
 */
function toggleMark(mark: InlineMark): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const tree = treeOf(state)
    dispatch(
      state.update(
        state.changeByRange((range) => {
          const node = enclosing(tree, range, mark.node)
          const open = node?.firstChild
          const close = node?.lastChild
          if (open && close && open !== close && open.name === mark.mark && close.name === mark.mark) {
            const changes = state.changes([
              { from: open.from, to: open.to },
              { from: close.from, to: close.to },
            ])
            return { changes, range: range.map(changes) }
          }
          const text = state.sliceDoc(range.from, range.to)
          const [before, after] = mark.delimiters(text)
          if (range.empty && state.sliceDoc(range.from - before.length, range.from) === before && state.sliceDoc(range.to, range.to + after.length) === after) {
            const changes = state.changes([
              { from: range.from - before.length, to: range.from },
              { from: range.to, to: range.to + after.length },
            ])
            return { changes, range: range.map(changes) }
          }
          const inner = range.from + before.length
          return { changes: { from: range.from, to: range.to, insert: before + text + after }, range: EditorSelection.range(inner, inner + text.length) }
        }),
        { scrollIntoView: true, userEvent: "input" },
      ),
    )
    return true
  }
}

export const toggleBold = toggleMark(BOLD)
export const toggleItalic = toggleMark(ITALIC)
export const toggleStrikethrough = toggleMark(STRIKETHROUGH)
export const toggleHighlight = toggleMark(HIGHLIGHT)
export const toggleInlineCode = toggleMark(INLINE_CODE)

export const isBold = inMark(BOLD)
export const isItalic = inMark(ITALIC)
export const isStrikethrough = inMark(STRIKETHROUGH)
export const isHighlight = inMark(HIGHLIGHT)
export const isInlineCode = inMark(INLINE_CODE)

// ---- Blocks -------------------------------------------------------------------------------------------------------------------

type BlockOptions = {
  /** Where the caret goes: an offset into the block, or the line behind it. */
  caret: number | "after"
  /** How many characters from the caret on are selected. Default 0. */
  select?: number
  /** The text the block replaces. Default: nothing, at the end of the selection. */
  range?: { from: number; to: number }
}

/** Whether `pos` is in text a block must not be written into: a code fence or front matter, or the inside of a row of a table. */
function insideProtectedBlock(tree: Tree, pos: number): boolean {
  for (const side of [-1, 1] as const) {
    for (let node: SyntaxNode | null = tree.resolveInner(pos, side); node; node = node.parent) {
      if (node.name === "FencedCode" || node.name === "FrontMatter") return true
      if (node.name === "Table" && pos > node.from && pos < node.to) return true
    }
  }
  return false
}

/**
 * Whether a block can be written at the selection. Not in a code fence, where the new fence would close the old one and make the rest
 * of the text code; not in front matter, where `---` would end it; not inside a row of a table, which would end the table. In a quote or
 * a list item the block is written at the top level: the quote or the item ends there, and the rest of its line follows as a paragraph.
 * Every command that writes a block, and the entries of the menu for them, ask this.
 */
export function canInsertBlock(state: EditorState): boolean {
  const tree = treeOf(state)
  const { from, to } = state.selection.main
  return !insideProtectedBlock(tree, from) && !insideProtectedBlock(tree, to)
}

/**
 * Writes `text` as a block of its own: a blank line before it and after it, and the rest of the line it interrupts moves behind it.
 * Blank space in front of the block on its line goes, because four spaces would make the block code. `false`, and no change, where
 * `canInsertBlock` says no.
 */
export function insertBlock(text: string, { caret, select = 0, range }: BlockOptions): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly || !canInsertBlock(state)) return false
    const at = state.selection.main.to
    const { from, to } = range ?? { from: at, to: at }
    const first = state.doc.lineAt(from)
    const last = state.doc.lineAt(to)
    const before = state.sliceDoc(first.from, from)
    const after = state.sliceDoc(to, last.to)
    const start = before.trim() === "" ? first.from : from
    const end = after.trim() === "" ? last.to : to
    let prefix = ""
    if (before.trim() !== "") prefix = "\n\n"
    else if (first.number > 1 && state.doc.line(first.number - 1).text.trim() !== "") prefix = "\n"
    let suffix = ""
    if (after.trim() !== "") suffix = "\n\n"
    else if (last.number < state.doc.lines) suffix = state.doc.line(last.number + 1).text.trim() !== "" ? "\n" : ""
    else if (caret === "after") suffix = "\n"
    const anchor = start + prefix.length + (caret === "after" ? text.length + 1 : caret)
    dispatch(
      state.update({
        changes: { from: start, to: end, insert: prefix + text + suffix },
        selection: EditorSelection.range(anchor, anchor + select),
        scrollIntoView: true,
        userEvent: "input",
      }),
    )
    return true
  }
}

/** `text` in a code fence of its own, with the language, as `{ source, inner }`: `inner` is where the text starts. The fence is longer than any run of backticks in the text. */
export function fenced(text: string, language = ""): { source: string; inner: number } {
  let longest = 2
  for (const run of text.matchAll(/`+/g)) longest = Math.max(longest, run[0].length)
  const fence = "`".repeat(longest + 1)
  return { source: `${fence}${language}\n${text}\n${fence}`, inner: fence.length + language.length + 1 }
}

/** Puts the selection in a code fence of its own. With nothing selected the caret is inside an empty fence. */
export const insertCodeBlock: StateCommand = (target) => {
  const { state } = target
  const { source, inner } = fenced(state.sliceDoc(state.selection.main.from, state.selection.main.to))
  return insertBlock(source, { caret: inner, select: state.selection.main.to - state.selection.main.from, range: state.selection.main })(target)
}

// ---- Line prefixes: headings, lists, quotes -----------------------------------------------------------------------------------

/** What a family of line prefixes (heading, list, quote) is: how to read the prefix of a line, and the prefix of the n-th line. */
type LineKind = {
  /** The name of the kind among the kinds of the family, and the length of the prefix with its indent, or `null` for a line of another kind. */
  read: (text: string) => { kind: string; indent: number; length: number } | null
  kind: string
  marker: (index: number) => string
}

const HEADING_PREFIX = /^( {0,3})(#{1,6})[ \t]+/
const QUOTE_PREFIX = /^( {0,3})>[ \t]?/
const LIST_PREFIX = /^(\s*)([-*+]|\d+[.)])[ \t]+(\[[ xX]\](?:[ \t]+|$))?/

const readHeading: LineKind["read"] = (text) => {
  const found = HEADING_PREFIX.exec(text)
  return found && { kind: `h${found[2]!.length}`, indent: found[1]!.length, length: found[0].length }
}
const readQuote: LineKind["read"] = (text) => {
  const found = QUOTE_PREFIX.exec(text)
  return found && { kind: "quote", indent: found[1]!.length, length: found[0].length }
}
const readList: LineKind["read"] = (text) => {
  const found = LIST_PREFIX.exec(text)
  return found && { kind: found[3] ? "task" : /^\d/.test(found[2]!) ? "ordered" : "bullet", indent: found[1]!.length, length: found[0].length }
}

export const heading = (level: 1 | 2 | 3 | 4 | 5 | 6): LineKind => ({ read: readHeading, kind: `h${level}`, marker: () => `${"#".repeat(level)} ` })
export const BULLET_LIST: LineKind = { read: readList, kind: "bullet", marker: () => "- " }
export const ORDERED_LIST: LineKind = { read: readList, kind: "ordered", marker: (index) => `${index + 1}. ` }
export const TASK_LIST: LineKind = { read: readList, kind: "task", marker: () => "- [ ] " }
export const QUOTE: LineKind = { read: readQuote, kind: "quote", marker: () => "> " }

/** The lines of the selection, without the last one when the selection ends in front of it. */
function targetLines(state: EditorState) {
  const lines = new Map<number, Line>()
  for (const range of state.selection.ranges) {
    const last = state.doc.lineAt(range.to)
    const end = !range.empty && range.to === last.from ? last.number - 1 : last.number
    for (let n = state.doc.lineAt(range.from).number; n <= end; n++) lines.set(n, state.doc.line(n))
  }
  return [...lines.values()].sort((a, b) => a.number - b.number)
}

/** The lines a line command works on: the ones with text, or all of them when none has any. */
function scopeOf(state: EditorState) {
  const lines = targetLines(state)
  const written = lines.filter((line) => line.text.trim() !== "")
  return written.length ? written : lines
}

/** Whether every line of the selection has the kind, so the next press of its command takes the prefix off. */
export const isLineKind =
  (kind: LineKind) =>
  (state: EditorState): boolean =>
    scopeOf(state).every((line) => kind.read(line.text)?.kind === kind.kind)

/**
 * Gives every line of the selection the prefix of the kind, or takes it off when all of them have it. A line with another prefix of the
 * same family (`## ` for `# `, a bullet for a number) gets the new one in its place and keeps its indent. Blank lines stay as they
 * are unless every line is blank. An empty selection puts the caret behind the prefix.
 */
export function toggleLineKind(kind: LineKind): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const lines = scopeOf(state)
    const off = isLineKind(kind)(state)
    let index = 0
    let delta = 0
    const changes = lines.map((line) => {
      const found = kind.read(line.text)
      const indent = found?.indent ?? /^[ \t]*/.exec(line.text)![0].length
      const insert = off ? "" : kind.marker(index++)
      const to = line.from + (found?.length ?? indent)
      delta = insert.length - (to - (line.from + indent))
      return { from: line.from + indent, to, insert }
    })
    const spec: TransactionSpec = { changes, scrollIntoView: true, userEvent: "input" }
    if (state.selection.main.empty && !off) spec.selection = { anchor: lines[0]!.to + delta }
    dispatch(state.update(spec))
    return true
  }
}

export const toggleBulletList = toggleLineKind(BULLET_LIST)
export const toggleOrderedList = toggleLineKind(ORDERED_LIST)
export const toggleTaskList = toggleLineKind(TASK_LIST)
export const toggleQuote = toggleLineKind(QUOTE)
export const toggleHeading = (level: 1 | 2 | 3 | 4 | 5 | 6): StateCommand => toggleLineKind(heading(level))

/** The task hotkey: on a task line it switches the box, elsewhere it turns the lines into tasks. */
export const cycleTaskLine: StateCommand = (target) => {
  const { state, dispatch } = target
  if (state.readOnly) return false
  const line = state.doc.lineAt(state.selection.main.head)
  const task = TASK_LINE.exec(line.text)
  if (!task) return toggleTaskList(target)
  const box = line.from + task[1]!.length + 3
  dispatch(state.update({ changes: { from: box, to: box + 1, insert: /[xX]/.test(task[2]!) ? " " : "x" }, userEvent: "input" }))
  return true
}

// ---- Links --------------------------------------------------------------------------------------------------------------------

/**
 * Whether `markdownLink` can write the address so that the view links it: the address passes the allow-list as typed and as the view
 * reads it after the destination is formatted and decoded (`&#47;&#47;host` is `//host`).
 */
export function isLinkable(address: string): boolean {
  const target = address.trim()
  return isAllowedHref(target) && isAllowedHref(linkTarget(formatMarkdownDestination(target)))
}

/** Whether the main selection lies in a link. */
export const isLink = (state: EditorState): boolean => enclosing(treeOf(state), state.selection.main, "Link") !== null

/**
 * Writes a link for `address` over the selection, with the selected text as its text, else `text`, else the address itself. `false`,
 * and no change, for an address that `isAllowedHref` refuses.
 */
export function insertLink(address: string, text?: string): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly || !isLinkable(address)) return false
    const target = address.trim()
    dispatch(
      state.update(
        state.changeByRange((range) => {
          const insert = markdownLink(state.sliceDoc(range.from, range.to) || text || target, target)
          return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.cursor(range.from + insert.length) }
        }),
        { scrollIntoView: true, userEvent: "input" },
      ),
    )
    return true
  }
}

// ---- Fenced code at the end of the document -----------------------------------------------------------------------------------

/**
 * Enter on an empty line inside a code block that ends the document leaves the block: it removes the empty line and opens a paragraph
 * behind the closing fence. Anywhere else it does nothing, so the default Enter and the list continuation stay in charge.
 */
export const exitFencedCode: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  const main = state.selection.main
  if (!main.empty) return false
  const line = state.doc.lineAt(main.head)
  if (line.text.trim() !== "") return false
  let block = syntaxTree(state).resolveInner(main.head, -1)
  while (block.parent && block.name !== "FencedCode") block = block.parent
  if (block.name !== "FencedCode" || block.to < state.doc.length) return false
  const closing = state.doc.lineAt(block.to)
  if (line.number >= closing.number) return false
  dispatch(
    state.update({
      changes: [
        { from: line.from - 1, to: line.to },
        { from: closing.to, insert: "\n" },
      ],
      selection: { anchor: closing.to - (line.to - (line.from - 1)) + 1 },
      scrollIntoView: true,
      userEvent: "input",
    }),
  )
  return true
}

// ---- Lists: Tab and Shift-Tab -------------------------------------------------------------------------------------------------

function selectedLines(state: EditorState): number[] {
  const numbers = new Set<number>()
  for (const range of state.selection.ranges) {
    for (let n = state.doc.lineAt(range.from).number; n <= state.doc.lineAt(range.to).number; n++) numbers.add(n)
  }
  return [...numbers].sort((a, b) => a - b)
}

/**
 * The edits that number the ordered lists a move touched again. A move touches the lists that hold a moved item (an indent and an
 * outdent change the list it joins and the list it leaves) and the lists inside a moved item. The syntax tree finds them, so a code
 * block, front matter, a quote and every other list stay as written. A list keeps the number of its first item; a list that starts with
 * a moved item is a new one and starts at 1. Line numbers are the same before and after a move, which only changes indents.
 */
function renumberChanges(state: EditorState, moved: Set<number>) {
  const tree = ensureSyntaxTree(state, state.doc.length, 200)
  if (!tree) return []
  const lists = new Map<number, SyntaxNode>()
  for (const n of moved) {
    const line = state.doc.line(n)
    const item = tree.resolveInner(line.from + (LIST_LINE.exec(line.text)?.[1]!.length ?? 0), 1)
    let node: SyntaxNode | null = item
    while (node && node.name !== "ListItem") node = node.parent
    if (!node) continue
    // Walks the ancestors of the item and its descendants, and no sibling.
    tree.iterate({
      from: node.from,
      to: node.to,
      enter: (ref) => {
        if (ref.name === "OrderedList") lists.set(ref.from, ref.node)
      },
    })
  }
  const changes: { from: number; to: number; insert: string }[] = []
  for (const list of lists.values()) {
    const items = list.getChildren("ListItem")
    const first = items[0]?.getChild("ListMark")
    if (!first) continue
    const start = moved.has(state.doc.lineAt(first.from).number) ? 1 : Number(/^\d+/.exec(state.sliceDoc(first.from, first.to))?.[0] ?? 1)
    items.forEach((item, index) => {
      const mark = item.getChild("ListMark")
      const digits = mark && /^\d+/.exec(state.sliceDoc(mark.from, mark.to))?.[0]
      if (mark && digits && digits !== String(start + index)) changes.push({ from: mark.from, to: mark.from + digits.length, insert: String(start + index) })
    })
  }
  return changes.sort((a, b) => a.from - b.from)
}

/**
 * Indents (`direction` 1) or outdents (-1) the list lines of the selection and numbers the ordered lists they touch again, in one
 * transaction. An indent aligns under the content of the nearest shallower item, an outdent goes to its indent. `false` when no selected
 * line is a list line, so Tab keeps moving the focus there.
 */
export function indentList(direction: 1 | -1): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const numbers = selectedLines(state)
    if (!numbers.some((n) => LIST_LINE.test(state.doc.line(n).text))) return false
    const changes: { from: number; to: number; insert: string }[] = []
    const moved = new Set<number>()
    for (const n of numbers) {
      const line = state.doc.line(n)
      const item = LIST_LINE.exec(line.text)
      if (!item) continue
      const lead = item[1]!.length
      let target = direction > 0 ? lead + 2 : Math.max(0, lead - 2)
      if (direction < 0 && lead === 0) continue
      for (let p = n - 1; p >= 1; p--) {
        const above = state.doc.line(p).text
        const parent = LIST_LINE.exec(above)
        if (!parent) break
        const parentLead = parent[1]!.length
        if (direction > 0 ? parentLead <= lead : parentLead < lead) {
          target = direction > 0 ? parentLead + parent[2]!.length + 1 : parentLead
          break
        }
      }
      if (direction > 0 && target <= lead) target = lead + 2
      changes.push({ from: line.from, to: line.from + lead, insert: " ".repeat(target) })
      moved.add(n)
    }
    if (!changes.length) return true
    const spec = { changes, scrollIntoView: true, userEvent: direction > 0 ? "indent" : "dedent" }
    // The numbers follow the result of the move, so the second edit reads the document the first one made.
    const renumber = renumberChanges(state.update(spec).state, moved)
    dispatch(renumber.length ? state.update(spec, { changes: renumber, sequential: true }) : state.update(spec))
    return true
  }
}

// ---- The extension --------------------------------------------------------------------------------------------------------------

// Option+letter composes a character on macOS, so `event.key` is not "c" there; the physical key `KeyC` is the same everywhere.
const codeBlockHotkey = EditorView.domEventHandlers({
  keydown: (event, view) => {
    if (!(event.altKey && event.shiftKey && !event.metaKey && !event.ctrlKey && event.code === "KeyC")) return false
    event.preventDefault()
    return insertCodeBlock(view)
  },
})

/**
 * Hotkeys (`Mod` is Cmd on macOS, else Ctrl): Mod-b bold, Mod-i italic, Mod-l task, Mod-Shift-c inline code, Alt-Shift-c code block,
 * Mod-Alt-Shift-Right and -Left indent and outdent a list. Tab and Shift-Tab do the same on list lines and leave the focus alone
 * elsewhere. Enter continues a list or a quote (`markdownKeymap`), and leaves a code block at the end of the document.
 */
export const markdownCommands: Extension = [
  Prec.highest(
    keymap.of([
      { key: "Enter", run: exitFencedCode },
      { key: "Mod-b", run: toggleBold },
      { key: "Mod-i", run: toggleItalic },
      { key: "Mod-l", run: cycleTaskLine },
      { key: "Mod-Shift-c", run: toggleInlineCode },
      { key: "Mod-Alt-Shift-ArrowRight", run: indentList(1) },
      { key: "Mod-Alt-Shift-ArrowLeft", run: indentList(-1) },
      { key: "Tab", run: indentList(1) },
      { key: "Shift-Tab", run: indentList(-1) },
    ]),
  ),
  codeBlockHotkey,
  Prec.high(keymap.of(markdownKeymap)),
]

// ---- Escaping in links and images ---------------------------------------------------------------------------------------------

/**
 * A link text or an alt text in one line, with `\`, `[`, `]`, `|` and a backtick escaped, so it cannot end the label early, open a second
 * node, split a cell of a table or pair with a backtick further on and become code.
 */
export const escapeMarkdownLinkLabel = (value = ""): string => value.replace(/\r\n|\r|\n/g, " ").replace(/([\\[\]|`])/g, "\\$1")

/**
 * A link destination: written as it is, or in `<...>` when it holds white space, a parenthesis, an angle bracket or a backslash.
 * A line break would end the destination and open a block, so it is written as `%0A`. A pipe and a backtick are escaped in both
 * forms, so the link survives in a cell of a table and next to a code span.
 */
export function formatMarkdownDestination(value = ""): string {
  const raw = value.replace(/\r\n|\r|\n/g, "%0A")
  if (!raw) return ""
  return /[\s()<>\\]/.test(raw) ? `<${raw.replace(/([\\<>|`])/g, "\\$1")}>` : raw.replace(/([|`])/g, "\\$1")
}

export const markdownLink = (text: string, url: string): string => `[${escapeMarkdownLinkLabel(text)}](${formatMarkdownDestination(url)})`
export const markdownImage = (alt: string, url: string): string => `![${escapeMarkdownLinkLabel(alt)}](${formatMarkdownDestination(url)})`

/** The destination of an image written in place (`markdownImage` reads back), or `null` for any other text. */
export function parseMarkdownImageDestination(markdown = ""): string | null {
  const angle = /^!\[(?:\\.|[^\]\\])*\]\(<((?:\\.|[^>])*)>\)$/.exec(markdown)
  if (angle) return angle[1]!.replace(/\\([\\<>|`])/g, "$1")
  // Without angle brackets the only escapes are the ones `formatMarkdownDestination` writes: a pipe and a backtick.
  return /^!\[(?:\\.|[^\]\\])*\]\((.*)\)$/.exec(markdown)?.[1]?.replace(/\\([|`])/g, "$1") ?? null
}
