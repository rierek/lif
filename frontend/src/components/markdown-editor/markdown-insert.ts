import type { EditorState } from "@codemirror/state"
import type { SyntaxNode } from "@lezer/common"

import { numberHeadings, removeHeadingNumbers } from "@/components/markdown/markdown"

import { fenced, insertBlock, treeOf, type StateCommand } from "./markdown-commands"
import { escapeTableCell, parseMarkdownTableBlock, serializeMarkdownTable, type MarkdownTable } from "./markdown-table"

/**
 * The commands that write a block into the text: a callout, a table of contents, a Mermaid diagram, a rule and a table, and the two that
 * write the numbers of the headings. Each one is a `StateCommand`, so a view and a bare state run it alike.
 */

// ---- Callouts -----------------------------------------------------------------------------------------------------------------

/** The four callout types the view colours: `info` blue, `note` yellow, `warning` red, `tip` green. */
export const CALLOUT_TYPES = ["info", "note", "warning", "tip"] as const
export type CalloutType = (typeof CALLOUT_TYPES)[number]

/**
 * Writes a callout: the selected lines as its body, or an empty body with the caret in it. The head line is `> [!type]` without a
 * title, so the view shows the name of the type.
 */
export function insertCallout(type: CalloutType): StateCommand {
  return (target) => {
    const { state } = target
    const main = state.selection.main
    const first = state.doc.lineAt(main.from)
    // A selection that ends in front of a line does not take that line.
    const lastLine = state.doc.lineAt(main.to)
    const last = !main.empty && main.to === lastLine.from ? state.doc.line(lastLine.number - 1) : lastLine
    const body = main.empty ? ["> "] : Array.from({ length: last.number - first.number + 1 }, (_, index) => state.doc.line(first.number + index).text).map((line) => (line === "" ? ">" : `> ${line}`))
    const source = [`> [!${type}]`, ...body].join("\n")
    // The callout takes the whole lines of the selection, so a selection that starts inside a line wraps that line.
    return insertBlock(source, { caret: source.length, range: main.empty ? main : { from: first.from, to: last.to } })(target)
  }
}

// ---- Table of contents, diagram, rule -----------------------------------------------------------------------------------------

/** A table of contents with the defaults of the view: every heading level, titled with the label of the view. */
export const insertToc: StateCommand = insertBlock("```toc\n```", { caret: "after" })

/** The source a new diagram starts with. It has no text of a language, and no address. */
export const MERMAID_SNIPPET = "flowchart TD\n  A --> B"

/** The selection as a Mermaid diagram, or a small one to start from. The caret is at the end of the source. */
export const insertMermaid: StateCommand = (target) => {
  const { from, to } = target.state.selection.main
  const text = from === to ? MERMAID_SNIPPET : target.state.sliceDoc(from, to)
  const { source, inner } = fenced(text, "mermaid")
  return insertBlock(source, { caret: inner + text.length, range: { from, to } })(target)
}

/**
 * A horizontal rule. At the very start of the text `---` would open front matter, so the rule is `***` there.
 */
export const insertRule: StateCommand = (target) => {
  const { state } = target
  const main = state.selection.main
  const atStart = state.doc.lineAt(main.to).number === 1 && state.sliceDoc(0, main.to).trim() === ""
  return insertBlock(atStart ? "***" : "---", { caret: "after" })(target)
}

// ---- Tables -------------------------------------------------------------------------------------------------------------------

/**
 * A table with the given header cells and two empty rows. The names are text: a pipe in one is escaped. The first header cell is
 * selected, so typing names the first column.
 */
export function insertTable(columns: readonly string[]): StateCommand {
  const header = columns.map(escapeTableCell)
  const source = serializeMarkdownTable({ header, align: header.map(() => "none"), rows: [header.map(() => ""), header.map(() => "")] })
  // The caret is behind the pipe and the space of the header line.
  return insertBlock(source, { caret: 2, select: header[0]?.length ?? 0 })
}

/**
 * The table that holds the caret, with its range and its rows, when it starts at the start of a line outside any quote or list and is
 * small enough to write again (`MAX_FORMAT_CELLS`).
 */
function tableAt(state: EditorState): { from: number; to: number; table: MarkdownTable } | null {
  const tree = treeOf(state)
  const head = state.selection.main.head
  // A caret at the end of the last row belongs to the table only from the side in front of it.
  for (const side of [1, -1] as const) {
    for (let node: SyntaxNode | null = tree.resolveInner(head, side); node; node = node.parent) {
      if (node.name !== "Table") continue
      if (node.parent?.name !== "Document" || state.doc.lineAt(node.from).from !== node.from) return null
      const table = parseMarkdownTableBlock(state.sliceDoc(node.from, node.to))
      return table && { from: node.from, to: node.to, table }
    }
  }
  return null
}

/** Whether the caret is in a table that `formatTable` can write again. */
export const isInTable = (state: EditorState): boolean => tableAt(state) !== null

/**
 * Writes the table under the caret in one shape: every row with the same number of cells, one space inside each pipe, and a delimiter
 * row with the alignment it had. The cells keep their text. `false` when the caret is in no table, or in one with more than
 * `MAX_FORMAT_CELLS` cells.
 */
export const formatTable: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  const found = tableAt(state)
  if (!found) return false
  const source = serializeMarkdownTable(found.table)
  if (source !== state.sliceDoc(found.from, found.to)) dispatch(state.update({ changes: { from: found.from, to: found.to, insert: source }, selection: { anchor: found.from }, userEvent: "input" }))
  return true
}

// ---- Numbering ----------------------------------------------------------------------------------------------------------------

/**
 * Applies a rewrite of the whole text as the edits it makes: the headings are the only lines that change, so each changed line is one
 * small edit, and the caret keeps its place in the text around them.
 */
function rewrite(transform: (markdown: string) => string): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const before = state.doc.toString()
    const after = transform(before)
    if (after === before) return true
    const oldLines = before.split("\n")
    const newLines = after.split("\n")
    const changes: { from: number; to: number; insert: string }[] = []
    if (oldLines.length === newLines.length) {
      let offset = 0
      oldLines.forEach((line, index) => {
        const next = newLines[index]!
        if (line !== next) {
          let start = 0
          while (start < line.length && start < next.length && line[start] === next[start]) start++
          let end = 0
          while (end < line.length - start && end < next.length - start && line[line.length - 1 - end] === next[next.length - 1 - end]) end++
          changes.push({ from: offset + start, to: offset + line.length - end, insert: next.slice(start, next.length - end) })
        }
        offset += line.length + 1
      })
    } else {
      changes.push({ from: 0, to: before.length, insert: after })
    }
    dispatch(state.update({ changes, userEvent: "input" }))
    return true
  }
}

/** Writes the number of every heading into the text (`1.`, `1.1`, `1.1.1`), and replaces the numbers that are there. */
export const numberHeadingsCommand: StateCommand = rewrite(numberHeadings)

/** Removes the number from the start of every heading, as `numberHeadings` writes it. */
export const removeNumbersCommand: StateCommand = rewrite(removeHeadingNumbers)
