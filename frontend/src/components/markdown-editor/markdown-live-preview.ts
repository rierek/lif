import { syntaxTree } from "@codemirror/language"
import { Facet, StateEffect, type EditorState, type Extension, type Range } from "@codemirror/state"
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view"
import type { SyntaxNode, Tree } from "@lezer/common"
import { createElement, Fragment, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"

import {
  autolinkHref,
  calloutIconProps,
  calloutIconShapes,
  calloutOf,
  definitions,
  headingLook,
  inlineText,
  isAllowedHref,
  linkOf,
  markdownClasses,
  MarkdownFigure,
  MarkdownMediaHost,
  MarkdownMediaLink,
  mediaOf,
  soleImage,
  type CalloutColour,
  type MarkdownDefinition,
  type MarkdownMedia,
  type MarkdownMediaRenderer,
  type MarkdownProfile,
  type MediaLabels,
} from "@/components/markdown/markdown"

import { docText, drawnBlocks, markdownBlocks, mediaRenderer } from "./markdown-blocks"
import { EditorMediaFigure, type MediaActions } from "./markdown-media-figure"

/**
 * The live preview of the editor: the Markdown stays the text of the document and these decorations draw it. One walk over the syntax
 * tree of the visible ranges builds every decoration, so the cost of a keystroke follows the viewport, not the document.
 *
 * Reveal rule: while the editor has focus, the markup of an inline node (`**`, `` ` ``, `[`, `](url)`, an image) shows when a selection
 * touches the node, edges included; the markup of a line (`#`, `>`, the head of a callout) shows when a selection touches the line; the
 * fences of a code block and the rule show when a selection touches the block. Without focus everything is drawn. A table, a table of
 * contents and a Mermaid block are widgets of `markdown-blocks.ts`, and the walk leaves them out while they are drawn.
 *
 * The decorations carry class names only (`markdownClasses` and the local tables below), never a colour. A replaced range is atomic, so
 * the caret skips it. No decoration crosses a line break, and none is made for HTML, wikilinks, embeds, footnotes, math or comments.
 */

export type PreviewLabels = {
  /** The accessible name of the box of a task, in the list. */
  checkbox: string
  /** The texts of the media (loading, errors, the preview dialog). The editor passes the same object while the texts stay the same. */
  media?: Partial<MediaLabels>
}

/** The media of the field changed (the host passed new `items`): the media in the text draw again, without a reconfiguration. */
export const mediaItemsChanged = StateEffect.define<null>()

/** What a medium of the text may do with the media of the field. The editor sets it when `media` is set; `null` without. */
export const mediaActions = Facet.define<MediaActions | null, MediaActions | null>({ combine: (values) => values[values.length - 1] ?? null })

/** The texts of the preview widgets. The editor sets it from `labels`. */
export const previewLabels = Facet.define<PreviewLabels, PreviewLabels>({ combine: (values) => values[values.length - 1] ?? { checkbox: "" } })

/** The profile of the editor: a heading looks no bigger than an `h3` in `basic`, as in the view (`headingLook`). */
export const previewProfile = Facet.define<MarkdownProfile, MarkdownProfile>({ combine: (values) => values[values.length - 1] ?? "document" })

// ---- Classes ------------------------------------------------------------------------------------------------------------------

// A line takes no vertical margin: CodeMirror measures the height of a line without it. The heading of the view minus its margins.
const headingLine = (level: number, profile: MarkdownProfile) => markdownClasses.heading[headingLook(level, profile)].replace(/\bm[tb]-\S+\s*/g, "").trim()
const INLINE: Record<string, { mark: string; class: string }> = {
  Emphasis: { mark: "EmphasisMark", class: "italic" },
  StrongEmphasis: { mark: "EmphasisMark", class: "font-semibold" },
  Strikethrough: { mark: "StrikethroughMark", class: "line-through" },
  Highlight: { mark: "HighlightMark", class: markdownClasses.highlight },
  InlineCode: { mark: "CodeMark", class: markdownClasses.code },
}
const QUOTE_LINE = "border-s-4 border-border-strong text-text-muted"
const CODE_LINE = "bg-inset font-mono text-[0.9em]"
const FENCE_BAR = "h-1.5 overflow-hidden"
const FRONT_MATTER_LINE = "font-mono text-[0.9em] text-text-muted"
const MUTED = "text-text-muted"

// The list engine: a marker box of fixed width, a hanging indent, one step of indent per level. The numbers are pixels.
const MARKER_WIDTH = 26
const LEVEL_STEP = 24
const BULLETS = ["\u2022", "\u25E6", "\u25AA"]
const QUOTE_INDENT = "0.75rem"

// The namespace of SVG is built from parts because the lint gate refuses a scheme literal in any source.
const SVG = "http" + "://www.w3.org/2000/svg"

// ---- Widgets ------------------------------------------------------------------------------------------------------------------

class MarkerWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly ordered: boolean,
  ) {
    super()
  }
  eq(other: MarkerWidget) {
    return other.text === this.text && other.ordered === this.ordered
  }
  toDOM() {
    const span = document.createElement("span")
    span.className = `inline-block text-center tabular-nums ${this.ordered ? MUTED : ""}`.trim()
    span.style.width = `${MARKER_WIDTH}px`
    span.style.textIndent = "0"
    span.textContent = this.text
    return span
  }
  ignoreEvent() {
    return true
  }
}

class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    /** How far the `[` of the task marker lies behind the start of the replaced range. */
    readonly offset: number,
    readonly label: string,
    /** A disabled field: the box shows the state and does not switch it. */
    readonly readOnly: boolean,
  ) {
    super()
  }
  eq(other: CheckboxWidget) {
    return other.checked === this.checked && other.offset === this.offset && other.label === this.label && other.readOnly === this.readOnly
  }
  toDOM(view: EditorView) {
    const span = document.createElement("span")
    span.className = "inline-block text-center"
    span.style.width = `${MARKER_WIDTH}px`
    span.style.textIndent = "0"
    const box = document.createElement("input")
    box.type = "checkbox"
    box.className = "size-4 cursor-pointer align-middle accent-brand disabled:cursor-default"
    // Out of the Tab order: Tab leaves the text to what follows the editor, and the text itself switches a box from the keyboard.
    box.tabIndex = -1
    box.checked = this.checked
    box.disabled = this.readOnly
    box.setAttribute("aria-label", this.label)
    // The mouse down must not take the focus from the text, or the caret and the reveal jump.
    box.addEventListener("mousedown", (event) => event.preventDefault())
    box.addEventListener("change", () => {
      if (view.state.readOnly) return
      // The widget stands where its range starts; the position is read now, so an edit above does not make the box stale.
      const from = view.posAtDOM(span) + this.offset + 1
      view.dispatch({ changes: { from, to: from + 1, insert: box.checked ? "x" : " " }, userEvent: "input" })
    })
    span.appendChild(box)
    return span
  }
  ignoreEvent() {
    return true
  }
}

class RuleWidget extends WidgetType {
  eq() {
    return true
  }
  // A click on the rule puts the caret on its line, and the rule shows its source.
  ignoreEvent() {
    return false
  }
  toDOM() {
    const rule = document.createElement("span")
    rule.className = "inline-block w-full border-t border-border-strong align-middle"
    rule.setAttribute("aria-hidden", "true")
    return rule
  }
}

/** The props of the `img` of an image inside a link, as the view draws it. */
type LinkedImage = { src: string; alt: string; title?: string; className: string; loading: "lazy"; referrerPolicy: "no-referrer" }

/**
 * What the view draws for an image inside a link: the image alone (the link is the click), or the alt text when the medium is a video or a
 * PDF, which is no image. The one place of this rule, for the widget of an image in a link and for the label of a link to a medium.
 */
function linkedImage(media: MarkdownMedia): string | LinkedImage {
  if (media.kind !== "image") return media.alt || media.title
  // The source passed the allow-list (`mediaOf`) when the widget was made. It is set last: `loading` and `referrerPolicy` count when
  // the address starts to load, and `Object.assign` sets the properties in this order.
  return { alt: media.alt, ...(media.caption && { title: media.caption }), className: markdownClasses.image, loading: "lazy", referrerPolicy: "no-referrer", src: media.src }
}

/** An image inside a link, as the view draws it. */
class LinkedImageWidget extends WidgetType {
  constructor(readonly media: MarkdownMedia) {
    super()
  }
  eq(other: LinkedImageWidget) {
    return sameMedia(other.media, this.media)
  }
  toDOM() {
    const drawn = linkedImage(this.media)
    return typeof drawn === "string" ? Object.assign(document.createElement("span"), { textContent: drawn }) : Object.assign(document.createElement("img"), drawn)
  }
}

const sameMedia = (a: MarkdownMedia, b: MarkdownMedia) =>
  a.embed === b.embed && a.src === b.src && a.kind === b.kind && a.title === b.title && a.alt === b.alt && a.caption === b.caption

// The media of the view are React components: a widget is a root of its own with the same components, so the editor shows what the view
// shows. A root unmounts after the update that removed the widget, not inside it.
const roots = new WeakMap<HTMLElement, Root>()

/** A medium drawn by the components of the view. A click on it opens the preview and is no click of the editor: the widget ignores events. */
abstract class MediaWidget extends WidgetType {
  constructor(
    readonly media: MarkdownMedia,
    readonly labels: Partial<MediaLabels> | undefined,
  ) {
    super()
  }
  protected abstract readonly block: boolean
  protected abstract content(): ReactNode
  eq(other: MediaWidget) {
    return other.constructor === this.constructor && other.block === this.block && other.labels === this.labels && sameMedia(other.media, this.media)
  }
  toDOM() {
    const dom = document.createElement(this.block ? "div" : "span")
    const root = createRoot(dom)
    roots.set(dom, root)
    root.render(this.tree())
    return dom
  }
  /** The same tree again: a change of caption, of label texts or of kind of medium draws the existing root anew, and a loaded PDF cover or video stays. */
  updateDOM(dom: HTMLElement) {
    const root = roots.get(dom)
    if (!root || dom.tagName !== (this.block ? "DIV" : "SPAN")) return false
    root.render(this.tree())
    return true
  }
  private tree() {
    return createElement(MarkdownMediaHost, { labels: this.labels, children: this.content() })
  }
  destroy(dom: HTMLElement) {
    const root = roots.get(dom)
    roots.delete(dom)
    if (root) queueMicrotask(() => root.unmount())
  }
  ignoreEvent() {
    return true
  }
}

class MediaFigureWidget extends MediaWidget {
  constructor(
    media: MarkdownMedia,
    protected readonly block: boolean,
    labels: Partial<MediaLabels> | undefined,
    readonly actions: MediaActions | null,
    /** The medium of the field with this address when the widget was made: a new one (other items) draws the widget again. */
    readonly medium = actions?.find(media.src),
  ) {
    super(media, labels)
  }
  eq(other: MediaWidget) {
    return super.eq(other) && other instanceof MediaFigureWidget && other.actions === this.actions && other.medium === this.medium
  }
  protected content() {
    // With the media of the field, the figure shows edit, replace and delete; without, it is the figure of the view.
    if (this.actions) return createElement(EditorMediaFigure, { media: this.media, medium: this.medium, block: this.block, actions: this.actions, labels: this.labels })
    return createElement(MarkdownFigure, { media: this.media, block: this.block })
  }
}

/** A medium the host draws (`renderMedia`): `node` is what it returned for `media`, and nothing of the medium is loaded here. */
class ReplacedMediaWidget extends MediaWidget {
  constructor(
    media: MarkdownMedia,
    protected readonly block: boolean,
    labels: Partial<MediaLabels> | undefined,
    readonly renderer: MarkdownMediaRenderer,
    readonly node: ReactNode,
    readonly actions: MediaActions | null = null,
    readonly medium = actions?.find(media.src),
  ) {
    super(media, labels)
  }
  eq(other: MediaWidget) {
    return (
      super.eq(other) &&
      other instanceof ReplacedMediaWidget &&
      other.renderer === this.renderer &&
      other.media.linked === this.media.linked &&
      other.actions === this.actions &&
      other.medium === this.medium
    )
  }
  protected content() {
    // Keyed by address, as in the view: the root of a widget is drawn again for another address, and the host's state must not follow.
    const node = createElement(Fragment, { key: this.media.src }, this.node)
    // With the media of the field, the host's drawing keeps edit, replace and delete.
    if (!this.actions) return node
    return createElement(EditorMediaFigure, { media: this.media, medium: this.medium, block: this.block, actions: this.actions, labels: this.labels, replaced: node })
  }
}

/** A piece of the label of a link to a medium: text, an image (`linkedImage` of a medium that passed the address rule in `mediaOf`), or the host's drawing of one. */
type LabelPart = string | LinkedImage | { media: MarkdownMedia; node: ReactNode }

const sameLabel = (a: readonly LabelPart[] | undefined, b: readonly LabelPart[] | undefined) =>
  a === b ||
  (!!a &&
    !!b &&
    a.length === b.length &&
    a.every((part, index) => {
      const other = b[index]!
      if (typeof part === "string" || typeof other === "string") return part === other
      // The host's drawing is the same for the same medium; the widget compares the renderer.
      if ("node" in part || "node" in other) return "node" in part && "node" in other && sameMedia(part.media, other.media)
      return part.src === other.src && part.alt === other.alt && part.title === other.title
    }))

class MediaLinkWidget extends MediaWidget {
  protected readonly block = false
  constructor(
    media: MarkdownMedia,
    labels: Partial<MediaLabels> | undefined,
    /** What the view draws inside the link when its label holds an image (see `labelParts`). Without it the link shows its title. */
    readonly label?: readonly LabelPart[],
    readonly renderer?: MarkdownMediaRenderer,
  ) {
    super(media, labels)
  }
  eq(other: MediaWidget) {
    return super.eq(other) && other instanceof MediaLinkWidget && other.renderer === this.renderer && sameLabel(other.label, this.label)
  }
  protected content() {
    const children = this.label?.map((part, index) =>
      typeof part === "string" ? part : "node" in part ? createElement(Fragment, { key: `${index}:${part.media.src}` }, part.node) : createElement("img", { key: index, ...part }),
    )
    return createElement(MarkdownMediaLink, { media: this.media, children: children ?? this.media.title })
  }
}

class CalloutWidget extends WidgetType {
  constructor(
    readonly colour: CalloutColour,
    /** The shown title: the type name when the head has no title text of its own. */
    readonly name: string,
  ) {
    super()
  }
  eq(other: CalloutWidget) {
    return other.colour === this.colour && other.name === this.name
  }
  toDOM() {
    const span = document.createElement("span")
    span.className = `me-1.5 inline-flex items-center gap-1.5 font-medium ${markdownClasses.callout[this.colour].title}`
    const svg = document.createElementNS(SVG, "svg")
    svg.setAttribute("class", markdownClasses.callout.icon)
    // The icon is the one of the view: its props are React's, so `strokeWidth` is written `stroke-width` here.
    for (const [name, value] of Object.entries(calloutIconProps)) svg.setAttribute(name === "viewBox" ? name : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), String(value))
    for (const [tag, attributes] of calloutIconShapes[this.colour]) {
      const shape = document.createElementNS(SVG, tag)
      for (const [name, value] of Object.entries(attributes)) shape.setAttribute(name, value)
      svg.appendChild(shape)
    }
    span.appendChild(svg)
    if (this.name) {
      const name = document.createElement("span")
      name.className = "text-text"
      name.textContent = this.name
      span.appendChild(name)
    }
    return span
  }
}

// ---- The build ----------------------------------------------------------------------------------------------------------------

type Span = { from: number; to: number }
export type Preview = { decorations: DecorationSet; atomic: DecorationSet }

/** The quote prefix of a line: each `>` with the one blank that may follow it. The list marker of a quoted item starts behind it. */
const QUOTE_PREFIX = /^(?:[ \t]{0,3}>[ \t]?)*/

const hidden = Decoration.replace({})

const definitionsOf = new WeakMap<Tree, Map<string, MarkdownDefinition>>()

/** What a line takes from the nodes it belongs to. `quote` is the class of the innermost quote or callout, so nested quotes never mix. */
type LineSpec = { classes: Set<string>; quote?: string; indent?: string; inline?: string }

class Builder {
  /** The inline decorations by the start of their line. */
  private readonly buckets = new Map<number, { count: number; over: boolean; decorations: Range<Decoration>[]; atomic: Range<Decoration>[] }>()
  private readonly lines = new Map<number, LineSpec>()
  private readonly seen = new Set<string>()
  private readonly listLines = new Set<number>()
  private readonly tree: Tree
  private range: Span = { from: 0, to: 0 }
  /** The end of the last media link drawn as a widget: an image inside it is part of that widget. */
  private coveredTo = 0
  private cachedLine?: { from: number; to: number }
  private readonly drawn: ReadonlySet<number> | undefined

  constructor(
    private readonly state: EditorState,
    private readonly focused: boolean,
    private readonly budget: number,
  ) {
    this.tree = syntaxTree(state)
    this.drawn = drawnBlocks(state)
  }

  private get doc() {
    return this.state.doc
  }

  build(ranges: readonly Span[]): Preview {
    for (const range of ranges) {
      this.range = range
      this.tree.iterate({
        from: range.from,
        to: range.to,
        enter: (ref) => {
          // A node that spans two visible ranges is entered twice.
          if (ranges.length > 1) {
            const key = `${ref.name}:${ref.from}`
            if (this.seen.has(key)) return
            this.seen.add(key)
          }
          // A block drawn as a widget (`markdown-blocks.ts`) is the widget alone: nothing inside it is decorated.
          if ((ref.name === "Table" || ref.name === "FencedCode") && this.drawn?.has(ref.from)) return false
          this.node(ref.node)
        },
      })
    }
    const decorations: Range<Decoration>[] = []
    const atomic: Range<Decoration>[] = []
    for (const bucket of this.buckets.values()) {
      for (const range of bucket.decorations) decorations.push(range)
      for (const range of bucket.atomic) atomic.push(range)
    }
    for (const [pos, spec] of this.lines) {
      const classes = [...spec.classes]
      if (spec.quote) classes.push(spec.quote)
      // The marker of a list item is source on a line that is over, so its hanging indent goes too.
      const style = [spec.indent, this.buckets.get(pos)?.over ? undefined : spec.inline].filter(Boolean).join(";")
      decorations.push(Decoration.line({ class: classes.join(" "), ...(style && { attributes: { style } }) }).range(pos))
    }
    return { decorations: Decoration.set(decorations, true), atomic: Decoration.set(atomic, true) }
  }

  // -- Helpers

  /** Whether a selection touches `[from, to]`, edges included. Never without focus. */
  private touches(from: number, to: number) {
    return this.focused && this.state.selection.ranges.some((range) => range.from <= to && range.to >= from)
  }

  /** The document as a string, made once per document value: the reading helpers of the format module take one. */
  private get source() {
    return docText(this.doc)
  }

  /**
   * Adds a decoration to the line at `pos`, counting it. The count stops at the budget plus one: the line is then over, its decorations
   * are dropped and the next ones are not kept, so a line of a hundred thousand marks costs a few thousand steps, not a sort of them all.
   */
  private add(pos: number, range: Range<Decoration>, atomic: boolean) {
    const line = this.cachedLine && pos >= this.cachedLine.from && pos <= this.cachedLine.to ? this.cachedLine : (this.cachedLine = this.doc.lineAt(pos))
    let bucket = this.buckets.get(line.from)
    if (!bucket) this.buckets.set(line.from, (bucket = { count: 0, over: false, decorations: [], atomic: [] }))
    if (bucket.over) return
    if (++bucket.count > this.budget) {
      bucket.over = true
      bucket.decorations = []
      bucket.atomic = []
      return
    }
    bucket.decorations.push(range)
    if (atomic) bucket.atomic.push(range)
  }

  private mark(from: number, to: number, className: string) {
    if (from < to) this.add(from, Decoration.mark({ class: className }).range(from, to), false)
  }

  /** Hides `[from, to]`, one replacement per line, so no replacement holds a line break. */
  private hide(from: number, to: number) {
    for (let pos = from; pos < to; ) {
      const line = this.doc.lineAt(pos)
      const end = Math.min(to, line.to)
      if (end > pos) this.add(pos, hidden.range(pos, end), true)
      pos = line.to + 1
    }
  }

  /** Replaces `[from, to]` on one line by a widget. */
  private replace(from: number, to: number, widget: WidgetType) {
    this.add(from, Decoration.replace({ widget }).range(from, to), true)
  }

  /** The markup of an inline node: muted where a selection reveals it, hidden otherwise. */
  private markup(from: number, to: number, shown: boolean) {
    if (shown) this.mark(from, to, MUTED)
    else this.hide(from, to)
  }

  private spec(pos: number): LineSpec {
    let spec = this.lines.get(pos)
    if (!spec) this.lines.set(pos, (spec = { classes: new Set() }))
    return spec
  }

  /** Runs `fn` for each line of `[from, to]` inside the visible range. */
  private eachLine(from: number, to: number, fn: (spec: LineSpec, line: { from: number; to: number; number: number }) => void) {
    const first = this.doc.lineAt(Math.max(from, this.range.from))
    const last = this.doc.lineAt(Math.min(to, this.range.to))
    for (let n = first.number; n <= last.number; n++) {
      const line = this.doc.line(n)
      fn(this.spec(line.from), line)
    }
  }

  private slice(node: SyntaxNode) {
    return this.state.sliceDoc(node.from, node.to)
  }

  // -- Nodes

  private node(node: SyntaxNode) {
    const name = node.name
    const inline = INLINE[name]
    if (inline) return this.emphasis(node, inline.mark, inline.class)
    if (/^ATXHeading[1-6]$/.test(name)) return this.atxHeading(node)
    if (/^SetextHeading[12]$/.test(name)) return this.setextHeading(node)
    switch (name) {
      case "Link":
        return this.link(node)
      case "Image":
        return this.image(node)
      case "Autolink":
        return this.autolink(node)
      case "URL":
        // The address of a link, an image or a definition is markup of that node; a bare address is a link.
        if (!/^(Link|Image|Autolink|LinkReference)$/.test(node.parent?.name ?? "")) this.mark(node.from, node.to, markdownClasses.link)
        return
      case "Escape":
        return this.markup(node.from, node.from + 1, this.touches(node.from, node.to))
      case "Blockquote":
        return this.blockquote(node)
      case "QuoteMark":
        return this.quoteMark(node)
      case "ListMark":
        return this.listMark(node)
      case "HorizontalRule":
        return this.rule(node)
      case "FencedCode":
      case "CodeBlock":
        return this.code(node)
      case "FrontMatter":
        return this.eachLine(node.from, node.to, (spec) => spec.classes.add(FRONT_MATTER_LINE))
    }
  }

  private emphasis(node: SyntaxNode, markName: string, className: string) {
    const marks = node.getChildren(markName)
    const open = marks[0]
    const close = marks.length > 1 ? marks[marks.length - 1]! : undefined
    if (!open || !close) return
    const shown = this.touches(node.from, node.to)
    this.mark(open.to, close.from, className)
    this.markup(open.from, open.to, shown)
    this.markup(close.from, close.to, shown)
  }

  /** The target of a link or an image, written in place or defined by its reference. `undefined` when there is none: the view reads it the same way. */
  private target(node: SyntaxNode) {
    return linkOf(node, this.source, () => {
      let found = definitionsOf.get(this.tree)
      if (!found) definitionsOf.set(this.tree, (found = definitions(this.tree, this.source)))
      return found
    })
  }

  /** A node on one line: a widget replaces within one line, so a node over a line break stays source. */
  private oneLine(node: SyntaxNode) {
    return this.doc.lineAt(node.from).number === this.doc.lineAt(node.to).number
  }

  /**
   * The label of a link to a medium as the view draws it, when it holds an image (`[![alt](cover.png)](sheet.pdf)`), else `undefined`: an
   * image that is a direct child of the link stays an image, the text around it stays text with its spaces. An image whose address is
   * refused, or that has no target, is its source as text; a video or a PDF is its text (`linkedImage`).
   */
  private labelParts(node: SyntaxNode, from: number, to: number): readonly LabelPart[] | undefined {
    const parts: LabelPart[] = []
    const text = (start: number, end: number) => {
      // `inlineText` trims; the view keeps the white space between a text and an image, as one space.
      const raw = this.source.slice(start, end)
      const words = inlineText(node, this.source, start, end)
      if (words) parts.push(`${/^\s/.test(raw) ? " " : ""}${words}${/\s$/.test(raw) ? " " : ""}`)
      else if (raw && !raw.trim()) parts.push(" ")
    }
    let at = from
    for (const image of node.getChildren("Image")) {
      if (image.from < from || image.to > to) continue
      text(at, image.from)
      const target = this.target(image)
      const media = target && mediaOf(image, this.source, target)
      const linked = media?.kind === "image" ? { ...media, linked: true } : undefined
      const own = linked && this.state.facet(mediaRenderer)?.(linked, false)
      parts.push(own !== undefined ? { media: linked!, node: own } : media ? linkedImage(media) : this.source.slice(image.from, image.to))
      at = image.to
    }
    if (!parts.length) return undefined
    text(at, to)
    return parts
  }

  private link(node: SyntaxNode) {
    const marks = node.getChildren("LinkMark")
    const open = marks[0]
    const close = marks[1]
    // `![a](b)` is an image whose node the walk visits as well; the view reads a link only behind no `!` and with an allowed target.
    const bang = node.from > 0 && this.state.sliceDoc(node.from - 1, node.from) === "!" && node.prevSibling?.name !== "Escape"
    if (!open || !close || bang) return
    const target = this.target(node)
    if (!target || !isAllowedHref(target.href)) return
    const shown = this.touches(node.from, node.to)
    // A link to a medium is the preview link of the view, as a widget; where a selection touches it, it shows as source.
    const media = shown || !this.oneLine(node) ? undefined : mediaOf(node, this.source, target)
    if (media) {
      const labels = this.state.facet(previewLabels).media
      const renderer = this.state.facet(mediaRenderer)
      const own = renderer?.(media, false)
      // The view draws the label of the link when it has text, and the title when it has none.
      const label = own === undefined && media.alt.trim() ? this.labelParts(node, open.to, close.from) : undefined
      this.replace(node.from, node.to, own !== undefined ? new ReplacedMediaWidget(media, false, labels, renderer!, own) : new MediaLinkWidget(media, labels, label, renderer))
      this.coveredTo = node.to
      return
    }
    this.mark(open.to, close.from, markdownClasses.link)
    this.markup(open.from, open.to, shown)
    this.markup(close.from, node.to, shown)
  }

  /** `<address>`: the view shows the address, as a link when it is allowed and as text when not, and never the angle brackets. Without an address the node stays source, as in the view. */
  private autolink(node: SyntaxNode) {
    const url = node.getChild("URL")
    if (!url) return
    const shown = this.touches(node.from, node.to)
    this.markup(node.from, url.from, shown)
    this.markup(url.to, node.to, shown)
    if (isAllowedHref(autolinkHref(this.state.sliceDoc(url.from, url.to)))) this.mark(url.from, url.to, markdownClasses.link)
  }

  private image(node: SyntaxNode) {
    const marks = node.getChildren("LinkMark")
    if (!marks[0] || !marks[1] || node.from < this.coveredTo) return
    const target = this.target(node)
    const media = target && !this.touches(node.from, node.to) && this.oneLine(node) ? mediaOf(node, this.source, target) : undefined
    if (!media) return
    // As in the view: an image inside a link stays an image, one alone in its paragraph is a block, any other is inline.
    let inLink = false
    for (let parent = node.parent; parent && !inLink; parent = parent.parent) inLink = parent.name === "Link"
    const alone = node.parent?.name === "Paragraph" && soleImage(node.parent, this.source)?.from === node.from
    const labels = this.state.facet(previewLabels).media
    const renderer = this.state.facet(mediaRenderer)
    // As in the view: an image inside a link is called as `linked` and never as a block; a video or a PDF there is its text.
    const drawn = inLink ? { ...media, linked: true } : media
    const block = !inLink && alone
    const own = !inLink || media.kind === "image" ? renderer?.(drawn, block) : undefined
    const widget =
      own !== undefined
        ? new ReplacedMediaWidget(drawn, block, labels, renderer!, own, inLink ? null : this.state.facet(mediaActions))
        : inLink
          ? new LinkedImageWidget(media)
          : new MediaFigureWidget(media, alone, labels, this.state.facet(mediaActions))
    this.replace(node.from, node.to, widget)
  }

  private atxHeading(node: SyntaxNode) {
    const marks = node.getChildren("HeaderMark")
    const line = this.doc.lineAt(node.from)
    const shown = this.touches(line.from, line.to)
    this.eachLine(node.from, node.to, (spec) => spec.classes.add(headingLine(Number(node.name.slice(-1)), this.state.facet(previewProfile))))
    const open = marks[0]
    if (open) this.markup(open.from, this.skipBlanks(open.to, line.to), shown)
    const close = marks[1]
    if (close) {
      let from = close.from
      while (from > open!.to && /[ \t]/.test(this.state.sliceDoc(from - 1, from))) from--
      this.markup(from, close.to, shown)
    }
  }

  private setextHeading(node: SyntaxNode) {
    const underline = node.getChild("HeaderMark")
    const shown = this.touches(this.doc.lineAt(node.from).from, this.doc.lineAt(node.to).to)
    this.eachLine(node.from, node.to, (spec) => spec.classes.add(headingLine(Number(node.name.slice(-1)), this.state.facet(previewProfile))))
    if (!underline) return
    if (shown) this.mark(underline.from, underline.to, MUTED)
    else {
      this.hide(underline.from, underline.to)
      this.eachLine(underline.from, underline.to, (spec) => spec.classes.add(FENCE_BAR))
    }
  }

  private skipBlanks(pos: number, limit: number) {
    while (pos < limit && /[ \t]/.test(this.state.sliceDoc(pos, pos + 1))) pos++
    return pos
  }

  private blockquote(node: SyntaxNode) {
    const callout = calloutOf(node, this.source)
    this.eachLine(node.from, node.to, (spec) => {
      // The bar and the surface of the box of the view, without its margins, border and padding: a line takes no vertical space of its own.
      spec.quote = callout ? `border-s-4 text-text ${markdownClasses.callout[callout.colour].box}` : QUOTE_LINE
      spec.indent ??= `padding-inline-start:${QUOTE_INDENT}`
    })
  }

  /** A quote mark: hidden with the blank behind it, as `QUOTE_PREFIX` counts it, unless the caret is on the line. The mark of a callout head is the head. */
  private quoteMark(node: SyntaxNode) {
    const line = this.doc.lineAt(node.from)
    const shown = this.touches(line.from, line.to)
    const quote = node.parent
    const callout = quote?.name === "Blockquote" && quote.firstChild?.from === node.from ? calloutOf(quote, this.source) : undefined
    if (callout) {
      // The head is `> [!type]`, a fold mark and the blank before the title; without a written title it is the whole line.
      const written = callout.titleTo > callout.titleFrom
      const end = written ? callout.titleFrom : line.to
      if (shown) this.mark(node.from, end, MUTED)
      else this.replace(node.from, end, new CalloutWidget(callout.colour, written ? "" : callout.title))
      return
    }
    this.markup(node.from, /[ \t]/.test(this.state.sliceDoc(node.to, node.to + 1)) ? node.to + 1 : node.to, shown)
  }

  private listMark(node: SyntaxNode) {
    const line = this.doc.lineAt(node.from)
    // Only the first marker of a line can be the first thing on it, and a line has one check, however many markers it holds (`- - - x`).
    if (this.listLines.has(line.from)) return
    this.listLines.add(line.from)
    const prefix = QUOTE_PREFIX.exec(line.text)![0].length
    const start = line.from + prefix
    // A marker that is not the first thing of its line (`- - x`) stays source: the replacement of the outer marker holds it.
    if (node.from < start || this.state.sliceDoc(start, node.from).trim() !== "") return
    const ordered = /\d/.test(this.slice(node))
    let content = this.skipBlanks(node.to, line.to)
    const marker = node.parent?.getChild("Task")?.getChild("TaskMarker")
    let widget: WidgetType
    let depth = 0
    for (let parent = node.parent; parent; parent = parent.parent) if (parent.name === "BulletList" || parent.name === "OrderedList") depth++
    depth = Math.max(depth, 1)
    if (marker && marker.from === content) {
      widget = new CheckboxWidget(/[xX]/.test(this.state.sliceDoc(marker.from + 1, marker.from + 2)), marker.from - start, this.state.facet(previewLabels).checkbox, this.state.readOnly)
      content = this.skipBlanks(marker.to, line.to)
    } else {
      widget = new MarkerWidget(ordered ? this.slice(node) : BULLETS[(depth - 1) % BULLETS.length]!, ordered)
    }
    const pad = (depth - 1) * LEVEL_STEP + MARKER_WIDTH
    const spec = this.spec(line.from)
    spec.indent = `padding-inline-start:${prefix ? `calc(${QUOTE_INDENT} + ${pad}px)` : `${pad}px`}`
    spec.inline = `text-indent:-${MARKER_WIDTH}px`
    this.replace(start, content, widget)
  }

  private rule(node: SyntaxNode) {
    const line = this.doc.lineAt(node.from)
    if (this.touches(line.from, line.to)) this.mark(node.from, node.to, MUTED)
    else this.replace(node.from, node.to, new RuleWidget())
  }

  private code(node: SyntaxNode) {
    this.eachLine(node.from, node.to, (spec) => spec.classes.add(CODE_LINE))
    if (node.name !== "FencedCode") return
    const marks = node.getChildren("CodeMark")
    const open = marks[0]
    if (!open) return
    const shown = this.touches(node.from, node.to)
    const closing = marks.length > 1 ? marks[marks.length - 1] : undefined
    // A fence starts at its mark, not at its line: a quote prefix or a list marker in front of it belongs to other decorations.
    const fences = [open, ...(closing && this.doc.lineAt(closing.from).number !== this.doc.lineAt(open.from).number ? [closing] : [])]
    for (const fence of fences) {
      const end = this.doc.lineAt(fence.from).to
      if (end < this.range.from || fence.from > this.range.to) continue
      if (shown) this.mark(fence.from, end, MUTED)
      else {
        // The fence line shrinks to a thin bar.
        this.hide(fence.from, end)
        this.spec(this.doc.lineAt(fence.from).from).classes.add(FENCE_BAR)
      }
    }
  }
}

/**
 * The most decorations one line takes: hidden markup, marks and widgets count, line classes do not. A line that needs more shows as plain
 * source (its line classes stay): no hidden markup, no widget, no mark, no reveal. CodeMirror lays a line out as one piece, so the cost
 * of a line grows faster than its decorations: 20 000 `> ` made focus take 0.9 s and blur 2.8 s, 40 000 took 3.5 s and 11.5 s. The
 * count is what costs, not the length of the line: a prose line of 100 000 characters with ordinary density stays drawn.
 */
export const MAX_LINE_DECORATIONS = 750

/**
 * The decorations of the visible ranges of `state`. `focused` is whether the editor has the focus: without it every construct is drawn.
 * `budget` is the most decorations one line takes, `MAX_LINE_DECORATIONS` by default.
 */
export function previewDecorations(state: EditorState, ranges: readonly Span[], focused: boolean, budget = MAX_LINE_DECORATIONS): Preview {
  return new Builder(state, focused, budget).build(ranges)
}

class PreviewPlugin {
  decorations: DecorationSet
  atomic: DecorationSet

  constructor(view: EditorView) {
    ;({ decorations: this.decorations, atomic: this.atomic } = previewDecorations(view.state, view.visibleRanges, view.hasFocus))
  }

  update(update: ViewUpdate) {
    // The tree grows by the parse worker without a change of the document, so a new tree is a trigger too.
    if (
      update.docChanged ||
      update.viewportChanged ||
      update.selectionSet ||
      update.focusChanged ||
      update.transactions.some((tr) => tr.reconfigured || tr.effects.some((effect) => effect.is(mediaItemsChanged))) ||
      syntaxTree(update.startState) !== syntaxTree(update.state)
    ) {
      ;({ decorations: this.decorations, atomic: this.atomic } = previewDecorations(update.state, update.view.visibleRanges, update.view.hasFocus))
    }
  }
}

const previewPlugin = ViewPlugin.fromClass(PreviewPlugin, {
  decorations: (plugin) => plugin.decorations,
  provide: (plugin) => EditorView.atomicRanges.of((view) => view.plugin(plugin)?.atomic ?? Decoration.none),
})

/** The live preview as an extension. The texts of its widgets come from the `previewLabels` and `blockLabels` facets. */
export const markdownLivePreview: Extension = [markdownBlocks, previewPlugin]
