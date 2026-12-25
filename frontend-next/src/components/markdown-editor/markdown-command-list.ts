import { redo, redoDepth, undo, undoDepth } from "@codemirror/commands"
import { StateEffect, type EditorState } from "@codemirror/state"

import {
  BULLET_LIST,
  canInsertBlock,
  heading,
  insertCodeBlock,
  isBold,
  isHighlight,
  isInlineCode,
  isItalic,
  isLineKind,
  isStrikethrough,
  ORDERED_LIST,
  QUOTE,
  TASK_LIST,
  toggleBold,
  toggleBulletList,
  toggleHeading,
  toggleHighlight,
  toggleInlineCode,
  toggleItalic,
  toggleOrderedList,
  toggleQuote,
  toggleStrikethrough,
  toggleTaskList,
  type StateCommand,
} from "./markdown-commands"
import { formatTable, insertCallout, insertMermaid, insertRule, insertTable, insertToc, isInTable, numberHeadingsCommand, removeNumbersCommand, type CalloutType } from "./markdown-insert"

/** The texts of the toolbar and its menus. They are texts of the host, in its language. */
export type MarkdownToolbarLabels = {
  /** The name of the toolbar. */
  toolbar: string
  bold: string
  italic: string
  strikethrough: string
  highlight: string
  inlineCode: string
  /** The name of the menu button for the heading levels, and the four entries of the menu. */
  heading: string
  heading1: string
  heading2: string
  heading3: string
  heading4: string
  bulletList: string
  numberedList: string
  taskList: string
  quote: string
  /** The name of the button that opens the link panel, and of the panel. */
  link: string
  /** The name of the input for the address of a link. */
  linkUrl: string
  applyLink: string
  /** The message when the typed address is outside the allow-list. */
  linkInvalid: string
  /** The name of the menu button for the blocks to insert, and its entries. */
  insert: string
  calloutInfo: string
  calloutNote: string
  calloutWarning: string
  calloutTip: string
  table: string
  formatTable: string
  /** The name of a column of a new table; the editor writes it with the number, as `Column 1`. */
  tableColumn: string
  toc: string
  mermaid: string
  codeBlock: string
  rule: string
  numberHeadings: string
  removeNumbers: string
  undo: string
  redo: string
}

export type MarkdownCommandId =
  | "bold"
  | "italic"
  | "strikethrough"
  | "highlight"
  | "inlineCode"
  | "heading1"
  | "heading2"
  | "heading3"
  | "heading4"
  | "bulletList"
  | "numberedList"
  | "taskList"
  | "quote"
  | "calloutInfo"
  | "calloutNote"
  | "calloutWarning"
  | "calloutTip"
  | "table"
  | "formatTable"
  | "toc"
  | "mermaid"
  | "codeBlock"
  | "rule"
  | "numberHeadings"
  | "removeNumbers"
  | "undo"
  | "redo"
  | "addMedia"
  | "mediaList"

/**
 * Where a command belongs in a menu with groups: `format` changes the text, `insert` writes a block, `history` is undo and redo. A
 * list that cannot undo (the slash list: its own text is part of the history) leaves `history` out.
 */
export type MarkdownCommandGroup = "format" | "insert" | "history"

/** One command of the editor, as the toolbar and a menu of commands show it. */
export type MarkdownCommand = {
  id: MarkdownCommandId
  /** The text of the label, in the language of the host. */
  label: string
  group: MarkdownCommandGroup
  /** `inline` commands work in any profile; `block` commands write blocks and need the profile `document`. */
  level: "inline" | "block"
  run: StateCommand
  /** Whether the text at the selection has what the command writes, for a toggle. */
  active?: (state: EditorState) => boolean
  /** Whether the command can run now, for the button or the entry of a menu. Default: yes. A block is not written into a code fence, front matter or a table row. */
  enabled?: (state: EditorState) => boolean
}

const CALLOUTS: readonly [CalloutType, MarkdownCommandId & `callout${string}`][] = [
  ["info", "calloutInfo"],
  ["note", "calloutNote"],
  ["warning", "calloutWarning"],
  ["tip", "calloutTip"],
]

/** Asks the editor to open the media dialog in a view. The commands "add media" and "media list" dispatch it; the editor opens the dialog. */
export const openMediaDialog = StateEffect.define<"add" | "list">()

const openMedia =
  (view: "add" | "list"): StateCommand =>
  ({ state, dispatch }) => {
    if (state.readOnly) return false
    dispatch(state.update({ effects: openMediaDialog.of(view) }))
    return true
  }

/** The texts of the two media commands; given only where the editor has `media`. */
export type MarkdownMediaCommandLabels = { addMedia: string; mediaList: string }

/**
 * Every command of the toolbar, once. The toolbar and any other list of commands (a menu, a slash list) read this list, so a command
 * has one name, one level and one run. The order is the order of the toolbar. `media` adds "add media" and "media list": without the
 * media of the field there is no media command.
 */
export function markdownCommandList(labels: MarkdownToolbarLabels, media?: MarkdownMediaCommandLabels): MarkdownCommand[] {
  const columns = [1, 2].map((index) => `${labels.tableColumn} ${index}`)
  const headings = [1, 2, 3, 4] as const
  const mediaCommands: MarkdownCommand[] = media
    ? [
        { id: "addMedia", label: media.addMedia, group: "insert", level: "inline", run: openMedia("add") },
        { id: "mediaList", label: media.mediaList, group: "insert", level: "inline", run: openMedia("list") },
      ]
    : []
  return [
    { id: "bold", label: labels.bold, group: "format", level: "inline", run: toggleBold, active: isBold },
    { id: "italic", label: labels.italic, group: "format", level: "inline", run: toggleItalic, active: isItalic },
    { id: "strikethrough", label: labels.strikethrough, group: "format", level: "inline", run: toggleStrikethrough, active: isStrikethrough },
    { id: "highlight", label: labels.highlight, group: "format", level: "inline", run: toggleHighlight, active: isHighlight },
    { id: "inlineCode", label: labels.inlineCode, group: "format", level: "inline", run: toggleInlineCode, active: isInlineCode },
    ...headings.map((level): MarkdownCommand => ({ id: `heading${level}`, label: labels[`heading${level}`], group: "format", level: "block", run: toggleHeading(level), active: isLineKind(heading(level)) })),
    { id: "bulletList", label: labels.bulletList, group: "format", level: "block", run: toggleBulletList, active: isLineKind(BULLET_LIST) },
    { id: "numberedList", label: labels.numberedList, group: "format", level: "block", run: toggleOrderedList, active: isLineKind(ORDERED_LIST) },
    { id: "taskList", label: labels.taskList, group: "format", level: "block", run: toggleTaskList, active: isLineKind(TASK_LIST) },
    { id: "quote", label: labels.quote, group: "format", level: "block", run: toggleQuote, active: isLineKind(QUOTE) },
    ...CALLOUTS.map(([type, id]): MarkdownCommand => ({ id, label: labels[id], group: "insert", level: "block", run: insertCallout(type), enabled: canInsertBlock })),
    { id: "table", label: labels.table, group: "insert", level: "block", run: insertTable(columns), enabled: canInsertBlock },
    { id: "formatTable", label: labels.formatTable, group: "insert", level: "block", run: formatTable, enabled: isInTable },
    { id: "toc", label: labels.toc, group: "insert", level: "block", run: insertToc, enabled: canInsertBlock },
    { id: "mermaid", label: labels.mermaid, group: "insert", level: "block", run: insertMermaid, enabled: canInsertBlock },
    { id: "codeBlock", label: labels.codeBlock, group: "insert", level: "block", run: insertCodeBlock, enabled: canInsertBlock },
    { id: "rule", label: labels.rule, group: "insert", level: "block", run: insertRule, enabled: canInsertBlock },
    { id: "numberHeadings", label: labels.numberHeadings, group: "format", level: "block", run: numberHeadingsCommand },
    { id: "removeNumbers", label: labels.removeNumbers, group: "format", level: "block", run: removeNumbersCommand },
    ...mediaCommands,
    { id: "undo", label: labels.undo, group: "history", level: "inline", run: undo, enabled: (state) => undoDepth(state) > 0 },
    { id: "redo", label: labels.redo, group: "history", level: "inline", run: redo, enabled: (state) => redoDepth(state) > 0 },
  ]
}
