import {
  acceptCompletion,
  autocompletion,
  closeCompletion,
  completionStatus,
  currentCompletions,
  pickedCompletion,
  selectedCompletionIndex,
  setSelectedCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSection,
} from "@codemirror/autocomplete"
import { ChangeSet, EditorState, Prec, StateEffect, StateField, type Extension } from "@codemirror/state"
import { EditorView, keymap, tooltips, ViewPlugin, type PluginValue, type ViewUpdate } from "@codemirror/view"

import type { MarkdownCommand, MarkdownCommandGroup } from "./markdown-command-list"
import { canInsertBlock } from "./markdown-commands"
import { inLiteralText, linkCompletions, linkQueryAt, type MarkdownLinkSource } from "./markdown-link"
import { cutText, hasLineBreak, LIST_LABEL_BUDGET, templateFields, type MarkdownTemplate } from "./markdown-templates"

/** The texts of the slash list and of the form of a template. They are texts of the host, in its language. */
export type MarkdownSlashLabels = {
  /** The name of the slash list, for a screen reader. */
  slash: string
  /** The headings of the groups of the list. */
  slashFormat: string
  slashInsert: string
  slashTemplates: string
  /** The line under a list that is cut to the free space: how many entries are out of sight, for example `3 more`. */
  slashMore: (count: number) => string
  /** The title of the form of a template with fields, for example `Fill in Maintenance report`. */
  templateFill: (name: string) => string
  templateInsert: string
  templateCancel: string
  /** The name of the close button of the form. */
  dialogClose: string
  /** The name of the link list, for a screen reader. Default "Links". */
  linkList?: string
}

/** What the slash list reads. The editor holds it in a ref and keeps it current, so a new list of templates never rebuilds the list. */
export type SlashSource = {
  commands: readonly MarkdownCommand[]
  templates: readonly MarkdownTemplate[]
  labels: MarkdownSlashLabels
  /** A template with fields was picked: the editor asks for the values, then calls `insertAtQuery`. */
  onTemplate: (pick: TemplatePick) => void
  /** The host's search behind the link list; without it `[[` opens nothing. */
  links?: MarkdownLinkSource
}

/** The `/query` a template replaces, and the text `{{selection}}` starts with. */
export type TemplatePick = { template: MarkdownTemplate; from: number; to: number; query: string; selection: string }

/** The longest query. A longer word after a `/` is a path or an address, not a command. */
const MAX_QUERY = 40

/** Whether the caret stands in the query of a link: a `/` there is part of the search, not a command. */
function linking(source: { readonly current: SlashSource }, state: EditorState): boolean {
  return !!source.current.links && !!linkQueryAt(state)
}

/**
 * The text a typed `/` replaced. Typing over a selection replaces it, so the selection of the author is gone when the list opens; this
 * keeps it for `{{selection}}`. `from` is where the `/` stands, kept through later edits.
 */
const replacedBySlash = StateField.define<{ from: number; text: string } | null>({
  create: () => null,
  update(value, transaction) {
    if (!transaction.docChanged) return value
    let found: { from: number; text: string } | null = null
    if (transaction.isUserEvent("input.type")) {
      transaction.changes.iterChanges((fromA, toA, fromB, _toB, inserted) => {
        if (toA > fromA && inserted.length === 1 && inserted.sliceString(0) === "/") found = { from: fromB, text: transaction.startState.sliceDoc(fromA, toA) }
      })
    }
    if (found) return found
    if (!value) return null
    const from = transaction.changes.mapPos(value.from, -1)
    return transaction.newDoc.sliceString(from, from + 1) === "/" ? { from, text: value.text } : null
  },
})

function selectionAt(state: EditorState, slash: number): string {
  const kept = state.field(replacedBySlash)
  return kept && kept.from === slash ? kept.text : ""
}

/**
 * Replaces the `/query` of a pick with `text` and puts the caret behind it, as one change, and tells whether it wrote. It writes nothing
 * into a read-only editor (a view takes any dispatch; the read-only state only stops its own input), and nothing when the text at the
 * range is no longer the query: the text of the editor changed since the pick, and the pick belongs to the text it was made in.
 */
export function insertAtQuery(view: EditorView, pick: Pick<TemplatePick, "from" | "to" | "query">, text: string, completion?: Completion): boolean {
  if (view.state.readOnly || pick.to > view.state.doc.length || view.state.sliceDoc(pick.from, pick.to) !== pick.query) return false
  view.dispatch({
    changes: { from: pick.from, to: pick.to, insert: text },
    selection: { anchor: pick.from + view.state.toText(text).length },
    scrollIntoView: true,
    userEvent: "input.complete",
    annotations: completion ? pickedCompletion.of(completion) : undefined,
  })
  return true
}

/** Runs a command of the toolbar in place of the `/query`: the query goes, then the command writes, and both are one change and one undo step. */
function runInPlaceOfQuery(view: EditorView, command: MarkdownCommand, range: { from: number; to: number }, completion: Completion): void {
  const removal = ChangeSet.of({ from: range.from, to: range.to }, view.state.doc.length)
  const bare = view.state.update({ changes: removal, selection: { anchor: range.from } }).state
  command.run({
    state: bare,
    dispatch: (transaction) =>
      view.dispatch({
        changes: removal.compose(transaction.changes),
        selection: transaction.selection,
        effects: transaction.effects,
        scrollIntoView: true,
        userEvent: "input.complete",
        annotations: pickedCompletion.of(completion),
      }),
  })
}

function heading(name: string): HTMLElement {
  const element = document.createElement("li")
  // No `id`, so the list reads it as a heading and not as an entry; a heading is not read twice by a screen reader.
  element.setAttribute("role", "presentation")
  element.setAttribute("aria-hidden", "true")
  element.className = "cm-slash-heading"
  element.textContent = name
  return element
}

function section(name: string, rank: number): CompletionSection {
  return { name, rank, header: () => heading(name) }
}

/** The word after the `/` that the caret stands in, as `{ slash, query }`, or `null` when there is none or the list must not open. */
function slashAt(state: EditorState, pos: number): { slash: number; query: string } | null {
  const line = state.doc.lineAt(pos)
  const windowFrom = Math.max(line.from, pos - MAX_QUERY - 1)
  const text = state.sliceDoc(windowFrom, pos)
  let at = text.length
  while (at > 0 && !/\s/.test(text[at - 1]!)) at--
  // The word is longer than the window: it is not a command.
  if (text[at] !== "/" || (at === 0 && windowFrom > line.from)) return null
  return { slash: windowFrom + at, query: text.slice(at + 1) }
}

/** What may stand in front of a `/` at the start of a line: indent, quote marks, a list marker, a task box, a heading mark. */
const LINE_START = /^[\s>]*(?:(?:[-*+]|\d{1,9}[.)]|#{1,6})\s+(?:\[[ xX]\]\s+)?)?$/

/** Whether the `/` at `slash` stands after text of the line, where it is more often text than a command. */
function afterText(state: EditorState, slash: number): boolean {
  const line = state.doc.lineAt(slash)
  return slash - line.from > MAX_LINE_START || !LINE_START.test(state.sliceDoc(line.from, slash))
}

/** The most of the line in front of a `/` that is read; a longer stretch is text. */
const MAX_LINE_START = 200

/** The most of a label that is read for a match. */
const MAX_LABEL_SCAN = 200

/**
 * Where `query` stands in `label` as the start of the label or of a word in it, case-insensitive, as `[from, to]`, or `null`. The first
 * match decides. A query is a prefix, never a loose pattern: `/var` in a text is a path, not a command.
 */
function matchOf(label: string, query: string): [number, number] | null {
  const head = label.slice(0, MAX_LABEL_SCAN).toLowerCase()
  const wanted = query.toLowerCase()
  // `indexOf` finds the places natively; one counts when it starts the label or a word of it.
  for (let at = head.indexOf(wanted); at !== -1; at = head.indexOf(wanted, at + 1)) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(head[at - 1]!)) return [Math.min(at, label.length), Math.min(at + wanted.length, label.length)]
  }
  return null
}

/** Whether the body of a template has a line break. The answer is kept for the template object, so a key in a long list reads no body. */
const blockBodies = new WeakMap<MarkdownTemplate, boolean>()

function isBlockBody(template: MarkdownTemplate): boolean {
  let block = blockBodies.get(template)
  if (block === undefined) blockBodies.set(template, (block = hasLineBreak(template.body)))
  return block
}

type Entry = { completion: Completion; rank: number }

/** The result of the list for the word at the caret, or `null`. It runs on every key, so it is cheap: one pass over the commands and the templates. */
function slashResult(source: { readonly current: SlashSource }, context: CompletionContext): CompletionResult | null {
  const { state } = context
  const caret = state.selection.main
  if (state.readOnly || !caret.empty) return null
  const found = slashAt(state, caret.head)
  if (!found || linking(source, state) || inLiteralText(state, caret.head) || inLiteralText(state, found.slash)) return null
  const { commands, templates, labels, onTemplate } = source.current
  const groups: Record<Exclude<MarkdownCommandGroup, "history"> | "templates", { section: CompletionSection; entries: Entry[] }> = {
    format: { section: section(labels.slashFormat, 0), entries: [] },
    insert: { section: section(labels.slashInsert, 1), entries: [] },
    templates: { section: section(labels.slashTemplates, 2), entries: [] },
  }
  const ranges = new WeakMap<Completion, [number, number]>()
  const add = (group: keyof typeof groups, label: string, apply: Completion["apply"], fits?: () => boolean) => {
    const match = found.query ? matchOf(label, found.query) : null
    if (found.query && !match) return
    // After the match: a long list of templates reads the body of those that match only.
    if (fits && !fits()) return
    const completion: Completion = { label, section: groups[group].section, apply }
    if (match) ranges.set(completion, match)
    // A match at the start of the label comes before one at the start of a later word.
    groups[group].entries.push({ completion, rank: match && match[0] > 0 ? 1 : 0 })
  }
  for (const command of commands) {
    if (command.group === "history" || command.enabled?.(state) === false) continue
    add(command.group, command.label, (view, completion, _from, to) => runInPlaceOfQuery(view, command, { from: found.slash, to }, completion))
  }
  // A body with a line break is a block, and goes where a block goes. Whether the caret allows one is the same for every template.
  let blockOk: boolean | undefined
  for (const template of templates) {
    const label = cutText(template.label, LIST_LABEL_BUDGET)
    const fits = () => !isBlockBody(template) || (blockOk ??= canInsertBlock(state))
    add("templates", label, (view, completion, _from, to) => {
      const pick: TemplatePick = { template, from: found.slash, to, query: view.state.sliceDoc(found.slash, to), selection: selectionAt(view.state, found.slash) }
      if (templateFields(template.body).length > 0) {
        closeCompletion(view)
        onTemplate(pick)
      } else {
        insertAtQuery(view, pick, template.body, completion)
      }
    }, fits)
  }
  const options = Object.values(groups).flatMap(({ entries }) => [...entries].sort((a, b) => a.rank - b.rank).map((entry) => entry.completion))
  if (!options.length) return null
  return {
    from: found.slash + 1,
    options,
    filter: false,
    getMatch: (completion) => ranges.get(completion) ?? [],
    // No `validFor`: every key builds the list again, here, so the library never filters it loosely.
    update: (_current, _from, _to, next) => slashResult(source, next),
  }
}

/** Set when a key moved the pick in the list; cleared by the next change of the text. */
const navigate = StateEffect.define<null>()
const navigated = StateField.define<boolean>({
  create: () => false,
  update: (value, transaction) => (transaction.docChanged ? false : transaction.effects.some((effect) => effect.is(navigate)) ? true : value),
})

/**
 * Before the keys of the library and of the lists: notes that the arrow keys moved the pick and leaves them to it, and takes the picked
 * link with Tab.
 */
const listKeys = (source: { readonly current: SlashSource }) =>
  Prec.highest(
    keymap.of([
      ...["ArrowDown", "ArrowUp", "PageDown", "PageUp"].map((key) => ({
        key,
        run: (view: EditorView) => {
          if (completionStatus(view.state) !== null) view.dispatch({ effects: navigate.of(null) })
          return false
        },
      })),
      { key: "Tab", run: (view: EditorView) => linking(source, view.state) && acceptCompletion(view) },
    ]),
  )

/** The count of the entries out of sight, in a line under the list that is cut to the free space and scrolls. */
class HiddenCount implements PluginValue {
  /** The elements whose size or scroll position changes the count: the tooltip, and the list, which the library makes anew now and then. */
  private watched: HTMLElement[] = []
  private readonly footer = document.createElement("div")
  private readonly resize = new ResizeObserver(() => this.refresh())
  private readonly scroll = () => this.refresh()
  private readonly leave = (event: FocusEvent) => {
    if (!(event.relatedTarget instanceof Node && this.view.dom.contains(event.relatedTarget))) closeCompletion(this.view)
  }
  // The Escape that closes the list is the list's alone: a dialog around the editor closes on any Escape that reaches the document, so
  // it is closed here, in the capture phase, and goes no further. It holds with the focus in the text and on the list. With no list the
  // key goes on as always (to the dialog, to the host).
  private readonly escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || completionStatus(this.view.state) === null) return
    // A list that is still asked for and not shown yet is dropped, and the key goes on.
    if (!this.view.dom.querySelector(".cm-tooltip-autocomplete")) {
      closeCompletion(this.view)
      return
    }
    event.preventDefault()
    event.stopPropagation()
    this.view.focus()
    closeCompletion(this.view)
  }
  // The focus can be on the list (it is a tab stop): there Enter takes the picked entry, as in the text, and the focus goes back to the
  // text. It listens on the tooltip, and a key on the list bubbles to it.
  private readonly keys = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return
    event.preventDefault()
    this.view.focus()
    acceptCompletion(this.view)
  }

  constructor(
    private readonly view: EditorView,
    private readonly source: { readonly current: SlashSource },
  ) {
    this.footer.className = "cm-slash-more"
    this.footer.setAttribute("aria-hidden", "true")
    this.view.dom.addEventListener("keydown", this.escape, true)
  }

  update(update: ViewUpdate) {
    // As soon as the library has made the list, so a reader of the page never sees it without its keyboard stop and its name.
    const list = this.view.dom.querySelector(".cm-tooltip-autocomplete > ul")
    if (list) {
      list.setAttribute("tabindex", "0")
      this.name(list)
    }
    this.unpickAfterText(update.state)
    this.refresh()
  }

  /** The library names every list by one phrase: the link list takes its own name. */
  private name(list: Element) {
    const { labels } = this.source.current
    const name = linking(this.source, this.view.state) ? (labels.linkList ?? "Links") : labels.slash
    if (list.getAttribute("aria-label") !== name) list.setAttribute("aria-label", name)
  }

  /**
   * After text of the line a `/` is more often text than a command, so the list opens with no entry picked: Enter stays a line break
   * until the arrow keys pick one. At the start of a line the first entry is picked, as the library does.
   */
  private unpickAfterText(state: EditorState) {
    if (completionStatus(state) !== "active" || selectedCompletionIndex(state) === null || state.field(navigated) || linking(this.source, state)) return
    const caret = state.selection.main
    const found = caret.empty ? slashAt(state, caret.head) : null
    if (!found || !afterText(state, found.slash)) return
    // Not inside the update: the library takes the effect as the next change.
    queueMicrotask(() => {
      if (this.view.dom.isConnected) this.view.dispatch({ effects: setSelectedCompletion(-1) })
    })
  }

  private refresh() {
    this.view.requestMeasure({
      key: this,
      read: () => {
        const tooltip = this.view.dom.querySelector<HTMLElement>(".cm-tooltip-autocomplete")
        const list = tooltip?.querySelector<HTMLElement>("ul")
        if (!tooltip || !list) return { tooltip: null, list: null, hidden: 0 }
        const box = list.getBoundingClientRect()
        let seen = 0
        for (const row of list.querySelectorAll<HTMLElement>("li[role=option]")) {
          const rect = row.getBoundingClientRect()
          if (rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) seen++
        }
        return { tooltip, list, hidden: Math.max(0, currentCompletions(this.view.state).length - seen) }
      },
      write: ({ tooltip, list, hidden }) => {
        this.watch(tooltip && list ? [tooltip, list] : [])
        if (!tooltip || !list) return
        // A list that scrolls needs a stop for the keyboard (axe: scrollable-region-focusable), as the body of a dialog does. The picked
        // entry is not the focus (it stays in the text), so Tab from the text reaches the list only to scroll it, and leaving it closes it.
        list.tabIndex = 0
        this.name(list)
        if (this.footer.parentElement !== tooltip) tooltip.appendChild(this.footer)
        this.footer.hidden = hidden === 0
        const text = hidden === 0 ? "" : this.source.current.labels.slashMore(hidden)
        if (this.footer.textContent !== text) this.footer.textContent = text
      },
    })
  }

  private watch(next: HTMLElement[]) {
    if (next.length === this.watched.length && next.every((element, index) => element === this.watched[index])) return
    for (const element of this.watched) {
      this.resize.unobserve(element)
      element.removeEventListener("scroll", this.scroll, true)
      element.removeEventListener("focusout", this.leave)
      element.removeEventListener("keydown", this.keys)
    }
    this.watched = next
    for (const element of next) {
      this.resize.observe(element)
      element.addEventListener("scroll", this.scroll, true)
      element.addEventListener("focusout", this.leave)
      if (element === next[0]) element.addEventListener("keydown", this.keys)
    }
  }

  destroy() {
    this.view.dom.removeEventListener("keydown", this.escape, true)
    this.resize.disconnect()
    for (const element of this.watched) {
      element.removeEventListener("scroll", this.scroll, true)
      element.removeEventListener("focusout", this.leave)
      element.removeEventListener("keydown", this.keys)
    }
  }
}

let topBox: HTMLElement | undefined

/**
 * Where the layout viewport starts in client rects, as a box fixed to its top reports it: 0 by the standard, less with the page
 * panned on iOS Safari 26, which counts them from the top of what shows.
 */
function layoutTop(doc: Document) {
  if (!topBox) {
    topBox = doc.createElement("div")
    topBox.setAttribute("aria-hidden", "true")
    topBox.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none"
  }
  if (!topBox.isConnected) doc.documentElement.appendChild(topBox)
  return topBox.getBoundingClientRect().top
}

/**
 * The part of the window the list may stand in: the whole window, and while an on-screen keyboard is up what it leaves, within
 * the box the field scrolls in: that box cuts off what reaches past it, under a head or a foot. CodeMirror opens the list on the side of the caret with more of it and cuts it to fit.
 */
function visibleSpace(view: EditorView) {
  const root = view.dom.ownerDocument.documentElement
  const space = { top: 0, left: 0, bottom: root.clientHeight, right: root.clientWidth }
  // The height the keyboard covers, set on <html> by the page (`lib/keyboard-inset`).
  const inset = parseFloat(root.style.getPropertyValue("--keyboard-inset"))
  // 0 is a keyboard too: a pan that takes the whole of it leaves nothing covered at the foot, but the top is off the screen.
  if (Number.isNaN(inset)) return space
  // Both ends count from where the client rects do, so that they compare with those of the caret.
  const top = layoutTop(view.dom.ownerDocument)
  space.top = top + (window.visualViewport?.offsetTop ?? 0)
  space.bottom += top - inset
  for (let box = view.dom.parentElement; box; box = box.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue
    const cut = box.getBoundingClientRect()
    space.top = Math.max(space.top, cut.top)
    space.bottom = Math.min(space.bottom, cut.bottom)
    break
  }
  return space
}

/** Whether the picked entry shows: a list without room, or of a caret that is out of sight, has none that does. */
function pickShows(view: EditorView): boolean {
  const row = view.dom.querySelector<HTMLElement>(".cm-tooltip-autocomplete li[aria-selected]")
  if (!row) return true
  const at = row.getBoundingClientRect()
  const list = row.parentElement!.getBoundingClientRect()
  const space = visibleSpace(view)
  const middle = (at.top + at.bottom) / 2
  return middle > Math.max(list.top, space.top) && middle < Math.min(list.bottom, space.bottom)
}

/** Enter never picks an entry nobody sees: the list closes, and the key does what it does in the text. */
const unseenEnter = Prec.highest(
  keymap.of([
    {
      key: "Enter",
      run: (view) => {
        if (completionStatus(view.state) === "active" && !pickShows(view)) closeCompletion(view)
        return false
      },
    },
  ]),
)

// Structure and colours from the tokens of the theme. CodeMirror styles are not in a CSS layer, so these rules take their place.
// The list is cut to the free space between the caret and the window edge by CodeMirror (it opens on the side with more room and
// shrinks); the list scrolls and the line under it says how many entries are out of sight.
const slashTheme = EditorView.theme({
  ".cm-tooltip.cm-tooltip-autocomplete": {
    display: "flex",
    flexDirection: "column",
    minWidth: "14rem",
    maxWidth: "min(24rem, calc(100vw - 1rem))",
    border: "1px solid var(--border)",
    borderRadius: "0.375rem",
    backgroundColor: "var(--popover)",
    color: "var(--text)",
    boxShadow: "0 4px 12px rgb(0 0 0 / 0.2)",
    fontSize: "0.875rem",
    overflow: "hidden",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    flex: "0 1 auto",
    minHeight: "0",
    height: "auto",
    maxHeight: "16rem",
    margin: "0",
    padding: "0.25rem",
    fontFamily: "inherit",
    whiteSpace: "normal",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": { padding: "0.375rem 0.5rem", borderRadius: "0.25rem", lineHeight: "1.25" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--brand-soft)", color: "var(--text)" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li .cm-completionMatchedText": { textDecoration: "none", fontWeight: "600" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li .cm-completionDetail": { fontStyle: "normal", color: "var(--text-muted)" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionDetail": { color: "var(--text)" },
  ".cm-slash-heading": { padding: "0.375rem 0.5rem 0.125rem", fontSize: "0.75rem", fontWeight: "600", color: "var(--text-muted)", listStyle: "none" },
  ".cm-slash-more": { order: "1", flex: "none", padding: "0.25rem 0.75rem", borderTop: "1px solid var(--border)", fontSize: "0.75rem", color: "var(--text-muted)" },
})

/**
 * The slash list: typing `/` at the start of a line or after a space opens the commands of the editor and the templates of the host,
 * filtered by what follows. It is `@codemirror/autocomplete` with its own source: keyboard, Escape and the choice are the library's.
 * `name` is the accessible name of the list. Not in code, front matter or an address, and not in a read-only editor.
 *
 * With `links` in the source the same extension opens the link list after `[[` (see `markdown-link`): one `autocompletion` can be
 * configured once.
 */
export function markdownSlash(source: { readonly current: SlashSource }, name: string): Extension {
  const links = linkCompletions(source)
  // One source for both lists: the links after `[[`, else the commands after `/`. Two sources would not do: while one of them is
  // still asked, the library holds the list of the other back, and every key would delay the slash list.
  const list = (context: CompletionContext) => links(context) ?? slashResult(source, context)
  return [
    EditorView.updateListener.of((update) => links.leave(update.state)),
    replacedBySlash,
    navigated,
    // Before the keys of the library, which come with its extension.
    listKeys(source),
    EditorState.phrases.of({ Completions: name }),
    // Ahead of the keys of the list, which have the same precedence.
    unseenEnter,
    tooltips({ tooltipSpace: visibleSpace }),
    autocompletion({
      override: [list],
      icons: false,
      maxRenderedOptions: 200,
      tooltipClass: () => "cm-slash",
    }),
    ViewPlugin.define((view) => new HiddenCount(view, source)),
    slashTheme,
  ]
}
