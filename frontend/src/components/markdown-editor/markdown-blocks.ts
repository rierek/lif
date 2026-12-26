import { syntaxTree } from "@codemirror/language"
import { Facet, StateEffect, StateField, type EditorSelection, type EditorState, type Extension, type Range, type Text } from "@codemirror/state"
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view"
import type { SyntaxNode, Tree } from "@lezer/common"
import { Component, createElement, type ReactElement, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"

import {
  codeLanguage,
  codeText,
  DEFAULT_MAX_LENGTH,
  definitions,
  diagramFits,
  linkReference,
  markdownClasses,
  MarkdownView,
  outline,
  tableCellCount,
  tableFits,
  TableTabStop,
  TocBlock,
  tocFits,
  tocOf,
  type MarkdownDefinition,
  type MarkdownHeading,
  type MarkdownToc,
  type MarkdownMediaRenderer,
  type MarkdownViewLabels,
} from "@/components/markdown/markdown"

/**
 * The block widgets of the live preview: a table, a table of contents and a Mermaid diagram are drawn by the components of
 * `MarkdownView` itself, mounted in a React root of their own, so the editor and the view draw one block one way.
 *
 * A widget replaces whole lines, and CodeMirror takes a widget that replaces a line break from a state field, not from a plugin; so
 * the blocks are found here, over the whole syntax tree, and not by the walk of the preview over the visible ranges. A block is a node
 * at the top of the document: a table or a code block inside a quote or a list stays source. Reveal rule: while the editor has the
 * focus, a block whose lines a selection touches shows its source, edges included; without the focus every block is drawn. A click on
 * a widget puts the caret at the start of the block, which shows the source.
 *
 * The budgets of the view hold, in document order, for what the editor draws: `MAX_TABLE_CELLS`, `MAX_TOC_ENTRIES`, `MAX_DIAGRAMS`
 * and `MAX_DIAGRAM_LENGTH` with the address check (`diagramFits`). A block outside them stays source, which is how the view shows a
 * block it does not draw as well.
 */

const NO_LABELS: MarkdownViewLabels = { copyCode: "", copied: "", tocTitle: "", diagramLoading: "", diagramError: "" }

/** The texts of the block widgets, the ones `MarkdownView` takes. The editor sets it from `labels`. */
export const blockLabels = Facet.define<MarkdownViewLabels, MarkdownViewLabels>({ combine: (values) => values[values.length - 1] ?? NO_LABELS })

const sameLabels = (a: MarkdownViewLabels, b: MarkdownViewLabels) =>
  a === b || (a.copyCode === b.copyCode && a.copied === b.copied && a.tocTitle === b.tocTitle && a.diagramLoading === b.diagramLoading && a.diagramError === b.diagramError)

// ---- The document as text -----------------------------------------------------------------------------------------------------

const texts = new WeakMap<Text, string>()

/** The document as one string, made once per document value: the reading helpers of the format module take one. */
export function docText(doc: Text): string {
  let text = texts.get(doc)
  if (text === undefined) texts.set(doc, (text = doc.toString()))
  return text
}

// ---- Widgets ------------------------------------------------------------------------------------------------------------------

type Mounted = { root: Root; observer: ResizeObserver }
const mounted = new WeakMap<HTMLElement, Mounted>()

/**
 * A block that fails to draw shows its source: the widget is a React root of its own, and an error in it would empty the block (and be an
 * uncaught error of the page) while the text of the editor goes on. It draws again when `source` changes.
 */
class BlockBoundary extends Component<{ source: string; children?: ReactNode }, { failed: boolean; source: string }> {
  state = { failed: false, source: this.props.source }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  static getDerivedStateFromProps(props: { source: string }, state: { source: string }) {
    return props.source === state.source ? null : { failed: false, source: props.source }
  }
  render() {
    return this.state.failed ? createElement("pre", { className: "m-0 overflow-x-auto font-mono text-sm whitespace-pre-wrap break-words", "data-block-source": "" }, this.props.source) : this.props.children
  }
}

abstract class BlockWidget extends WidgetType {
  /** The text of the block in the document: shown when the block cannot be drawn. */
  protected abstract readonly source: string
  /** What the widget draws. */
  protected abstract element(): ReactElement

  private draw() {
    return createElement(BlockBoundary, { source: this.source }, this.element())
  }

  toDOM(view: EditorView) {
    const dom = document.createElement("div")
    const root = createRoot(dom)
    // The height of a widget changes when it has drawn (the first render, a diagram after it, a new outline) and when a picture loads:
    // the observer sees every one of them and CodeMirror measures again.
    const observer = new ResizeObserver(() => view.requestMeasure())
    observer.observe(dom)
    mounted.set(dom, { root, observer })
    // The mouse down must not take the focus from the editor on its own: the caret goes to the block and the editor is focused, which
    // shows the source. A link inside is not followed, as in the text of the editor (a click, a middle click).
    dom.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || !view.state.facet(EditorView.editable)) return
      event.preventDefault()
      view.dispatch({ selection: { anchor: view.posAtDOM(dom) } })
      view.focus()
    })
    for (const type of ["click", "auxclick"]) dom.addEventListener(type, (event) => event.preventDefault())
    root.render(this.draw())
    return dom
  }

  // A widget that is not equal but of one kind at one place (a new outline) draws into the root it has: no new root, no flicker.
  updateDOM(dom: HTMLElement) {
    const found = mounted.get(dom)
    if (!found) return false
    found.root.render(this.draw())
    return true
  }

  destroy(dom: HTMLElement) {
    const found = mounted.get(dom)
    if (!found) return
    mounted.delete(dom)
    found.observer.disconnect()
    // CodeMirror destroys its widgets when the editor goes, and that can happen while React commits (the effect that destroys the editor
    // runs in the commit of its host). React refuses to unmount a root then, so the unmount follows when the stack is empty.
    queueMicrotask(() => found.root.unmount())
  }

  // The widget handles its events itself.
  ignoreEvent() {
    return true
  }
}

/** A block `MarkdownView` draws from its source alone: the view of that source is the widget. */
abstract class ViewBlockWidget extends BlockWidget {
  constructor(
    readonly value: string,
    readonly labels: MarkdownViewLabels,
    readonly renderMedia: MarkdownMediaRenderer | undefined,
  ) {
    super()
  }

  protected get source() {
    return this.value
  }

  eq(other: ViewBlockWidget) {
    return other.constructor === this.constructor && other.value === this.value && other.renderMedia === this.renderMedia && sameLabels(other.labels, this.labels)
  }

  protected element() {
    const view = createElement(MarkdownView, { value: this.value, labels: this.labels, renderMedia: this.renderMedia })
    return createElement(TableTabStop.Provider, { value: false }, view)
  }
}

class TableWidget extends ViewBlockWidget {}

class MermaidWidget extends ViewBlockWidget {}

/** The prefix of the links of a table of contents. They go nowhere in the editor, as no link does. */
const TOC_PREFIX = "markdown-editor"

class TocWidget extends BlockWidget {
  /** The headings the block lists, as the text that tells one outline from another. */
  private readonly outline: readonly string[]

  constructor(
    readonly options: MarkdownToc,
    readonly headings: readonly MarkdownHeading[],
    readonly labels: MarkdownViewLabels,
    /** The fence of the block; `eq` leaves it out, as it says nothing about what the block lists. */
    protected readonly source: string,
  ) {
    super()
    this.outline = headings.filter((h) => h.level >= options.minLevel && h.level <= options.maxLevel).map((h) => `${h.level} ${h.slug} ${h.text}`)
  }

  eq(other: TocWidget) {
    const { options } = this
    return (
      other.options.title === options.title &&
      other.options.minLevel === options.minLevel &&
      other.options.maxLevel === options.maxLevel &&
      other.options.style === options.style &&
      sameLabels(other.labels, this.labels) &&
      other.outline.length === this.outline.length &&
      other.outline.every((entry, i) => entry === this.outline[i])
    )
  }

  protected element() {
    const toc = createElement(TocBlock, { headings: this.headings, options: this.options, prefix: TOC_PREFIX, labels: this.labels })
    return createElement("div", { className: markdownClasses.root }, toc)
  }
}

// ---- The blocks ---------------------------------------------------------------------------------------------------------------

type Block = {
  /** The start of the first line and the end of the last line of the block: the range a widget replaces. */
  from: number
  to: number
  /** The start of the node, to tell the walk of the preview which nodes a widget stands for. */
  start: number
  widget: BlockWidget
}

// A character that has a meaning in a definition line is written with a backslash, which the view reads back as the character.
const escaped = (text: string) => text.replace(/[\\&"<>]/g, "\\$&")

/**
 * A definition as one line, `[key]: <href> "title"`, that the view reads back as the definition it is. `undefined` when one line cannot
 * hold it (a break in the address, a bracket in the label). The definition is the one of the `definitions()` map, so the quote or the
 * list it was written in no longer matters.
 */
function definitionLine(key: string, { href, title }: MarkdownDefinition): string | undefined {
  if (/[[\]\\\n]/.test(key) || /\n/.test(href)) return undefined
  return `[${key}]: <${escaped(href)}>${title === undefined ? "" : ` "${escaped(title.replace(/\s+/g, " "))}"`}`
}

/**
 * The definitions that the links and images of a table name, as text for the lines behind it, or `undefined` when the table is not to be
 * drawn: a table is drawn on its own, so a reference link in a cell needs its definition. Only the named ones, and `room` is what all
 * tables of the document may take together, so a definition used by a thousand tables is not copied a thousand times.
 */
function referencesOf(node: SyntaxNode, tree: Tree, source: string, known: () => ReadonlyMap<string, MarkdownDefinition>, room: { left: number }): string | undefined {
  const keys = new Set<string>()
  tree.iterate({
    from: node.from,
    to: node.to,
    enter(ref) {
      if (ref.name !== "Link" && ref.name !== "Image") return
      const key = linkReference(ref.node, source)
      if (key !== undefined) keys.add(key)
    },
  })
  const lines: string[] = []
  for (const key of keys) {
    const found = known().get(key)
    const line = found && definitionLine(key, found)
    if (!line) continue
    room.left -= line.length + 1
    if (room.left < 0) return undefined
    lines.push(line)
  }
  return lines.length > 0 ? `\n\n${lines.join("\n")}` : ""
}

/** The blocks of the document that get a widget, in order. */
function findBlocks(state: EditorState, tree: Tree, labels: MarkdownViewLabels): Block[] {
  const doc = state.doc
  const source = docText(doc)
  const blocks: Block[] = []
  let headings: MarkdownHeading[] | undefined
  let cells = 0
  let work = 0
  let diagrams = 0
  // Read from the whole tree at the first table that needs them, and once for the pass.
  let known: ReadonlyMap<string, MarkdownDefinition> | undefined
  const room = { left: DEFAULT_MAX_LENGTH }
  const add = (node: SyntaxNode, widget: BlockWidget) => {
    // A fence that is never closed runs to the end of the document and takes the final line break: that line is not part of the block.
    const end = node.to > node.from && doc.sliceString(node.to - 1, node.to) === "\n" ? node.to - 1 : node.to
    blocks.push({ from: doc.lineAt(node.from).from, to: doc.lineAt(end).to, start: node.from, widget })
  }
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (node.name === "Table") {
      const count = tableCellCount(node, { source })
      if (!tableFits(cells, count)) continue
      let value = source.slice(node.from, node.to)
      if (value.includes("[")) {
        const references = referencesOf(node, tree, source, () => (known ??= definitions(tree, source)), room)
        if (references === undefined) continue
        value += references
      }
      // The view shows a source over its length as plain text; a table that long stays source.
      if (value.length > DEFAULT_MAX_LENGTH) continue
      cells += count
      add(node, new TableWidget(value, labels, state.facet(mediaRenderer)))
    } else if (node.name === "FencedCode") {
      const options = tocOf(node, source)
      if (options) {
        headings ??= outline(tree, source)
        if (!tocFits(work, headings.length)) continue
        work += headings.length
        add(node, new TocWidget(options, headings, labels, source.slice(node.from, node.to)))
      } else if (codeLanguage(node, source) === "mermaid") {
        if (!diagramFits(codeText(node, source), diagrams)) continue
        diagrams++
        add(node, new MermaidWidget(source.slice(node.from, node.to), labels, undefined))
      }
    }
  }
  return blocks
}

const focus = StateEffect.define<boolean>()

type Blocks = {
  tree: Tree
  labels: MarkdownViewLabels
  /** Every block with a widget, drawn or shown as source. */
  blocks: readonly Block[]
  focused: boolean
  selection: EditorSelection
  decorations: DecorationSet
  /** The start of the nodes a widget is drawn for now. */
  starts: ReadonlySet<number>
}

function make(state: EditorState, tree: Tree, labels: MarkdownViewLabels, blocks: readonly Block[], focused: boolean): Blocks {
  const { selection } = state
  const decorations: Range<Decoration>[] = []
  const starts = new Set<number>()
  for (const block of blocks) {
    if (focused && selection.ranges.some((range) => range.from <= block.to && range.to >= block.from)) continue
    decorations.push(Decoration.replace({ widget: block.widget, block: true }).range(block.from, block.to))
    starts.add(block.start)
  }
  return { tree, labels, blocks, focused, selection, decorations: Decoration.set(decorations), starts }
}

const blocksField = StateField.define<Blocks>({
  create(state) {
    const tree = syntaxTree(state)
    const labels = state.facet(blockLabels)
    return make(state, tree, labels, findBlocks(state, tree, labels), false)
  },
  update(value, tr) {
    const tree = syntaxTree(tr.state)
    const labels = tr.state.facet(blockLabels)
    let focused = value.focused
    for (const effect of tr.effects) if (effect.is(focus)) focused = effect.value
    // The tree grows by the parse worker without a change of the document, so a new tree is a trigger too.
    const changed = tr.docChanged || tree !== value.tree || labels !== value.labels || tr.state.facet(mediaRenderer) !== tr.startState.facet(mediaRenderer)
    if (!changed && focused === value.focused && tr.state.selection.eq(value.selection)) return value
    return make(tr.state, tree, labels, changed ? findBlocks(tr.state, tree, labels) : value.blocks, focused)
  },
  provide: (field) => [EditorView.decorations.from(field, (value) => value.decorations), EditorView.atomicRanges.of((view) => view.state.field(field).decorations)],
})

/** The host's drawing of media, for the widgets of the blocks and of the text. The editor sets it from `renderMedia`. */
export const mediaRenderer = Facet.define<MarkdownMediaRenderer | undefined, MarkdownMediaRenderer | undefined>({ combine: (values) => values[values.length - 1] })

/** The start of the nodes the state draws as widgets, for the walk of the preview to leave out; `undefined` without the extension. */
export const drawnBlocks = (state: EditorState): ReadonlySet<number> | undefined => state.field(blocksField, false)?.starts

/** The block widgets as an extension. The texts of its widgets come from the `blockLabels` facet. */
export const markdownBlocks: Extension = [blocksField, EditorView.focusChangeEffect.of((_state, focusing) => focus.of(focusing))]
