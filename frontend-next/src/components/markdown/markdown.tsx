import type { SyntaxNode } from "@lezer/common"
import { createContext, createElement, Fragment, useContext, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react"

import { cn } from "@/lib/utils"
import { isAllowedSrc, labelTexts, mediaKind, MediaFigure, MediaPreview, type MediaKind, type MediaLabels } from "@/components/media/media"

import { MermaidDiagram } from "./markdown-mermaid"
import {
  autolinkHref,
  calloutIconProps,
  calloutIconShapes,
  calloutOf,
  codeLanguage,
  codeText,
  decodeEntity,
  decodeEscape,
  definitions,
  DEFAULT_MAX_LENGTH,
  diagramFits,
  firstParagraph,
  headingLook,
  headingRange,
  inlineText,
  linkOf,
  normalizeCaption,
  markdownClasses,
  MAX_NESTING,
  obsidianParser,
  outline,
  rangeText,
  referenceKey,
  SYNTAX,
  tableFits,
  tocFits,
  tocOf,
  tocTree,
  type MarkdownCallout,
  type MarkdownDefinition,
  type MarkdownHeading,
  type MarkdownProfile,
  type MarkdownToc,
  type TocItem,
} from "./markdown-format"

// The primary file is the public interface of the item: the format module is reached through it.
export {
  autolinkHref,
  calloutColour,
  calloutIconProps,
  calloutIconShapes,
  calloutOf,
  codeLanguage,
  codeText,
  DEFAULT_MAX_LENGTH,
  definitions,
  destinationOf,
  diagramFits,
  diagramLoadsAddress,
  firstParagraph,
  formatCaption,
  FrontMatter,
  headingLook,
  headingRange,
  Highlight,
  inlineText,
  isTocLanguage,
  linkOf,
  linkReference,
  linkTarget,
  markdownClasses,
  MAX_DIAGRAM_LENGTH,
  MAX_DIAGRAMS,
  MAX_NESTING,
  MAX_TABLE_CELLS,
  MAX_TOC_ENTRIES,
  modelLoadsAddress,
  normalizeCaption,
  numberHeadings,
  obsidianParser,
  outline,
  parseCaption,
  referenceKey,
  removeHeadingNumbers,
  shapeOf,
  writeCaption,
  slugOf,
  svgLoadsAddress,
  tableFits,
  tocFits,
  tocOf,
  tocTree,
} from "./markdown-format"
export type { CalloutColour, CaptionChange, MarkdownCallout, MarkdownDefinition, MarkdownHeading, MarkdownProfile, MarkdownToc, TocItem, TocStyle } from "./markdown-format"
// The address rule belongs to `media`: a medium loads only from an address it allows.
export { isAllowedSrc, labelTexts }
export type { MediaLabels }
export { MermaidDiagram } from "./markdown-mermaid"
export type { MermaidDiagramProps, MermaidLabels } from "./markdown-mermaid"

type MarkdownViewLabels = {
  /** The button on a code block. */
  copyCode: string
  /** Shown on that button for two seconds after the code was copied, and announced in a status region. */
  copied: string
  /** The title of a table of contents whose block has no `title` option. */
  tocTitle: string
  /** The name of an enabled task box whose task has no text (`onTaskToggle`). Default "Task". */
  task?: string
  /** Shown in place of a Mermaid diagram while it loads and draws. */
  diagramLoading: string
  /** The heading above the message and the source of a Mermaid diagram that failed. */
  diagramError: string
  /** The texts of the media (loading, errors, the preview dialog). Optional: the item has English defaults. */
  media?: Partial<MediaLabels>
}

type MarkdownViewProps = Omit<React.ComponentProps<"div">, "children"> & {
  value: string
  labels: MarkdownViewLabels
  /** Default "document". */
  profile?: MarkdownProfile
  /** Semantic level = source level + offset, at most 6. The look stays that of the source level. Default 0. */
  headingOffset?: number
  /**
   * The level of the heading the view sits under. The headings of the view then follow their nesting: the topmost ones one level
   * below, each deeper one one more, so no level is skipped whatever the source writes. It replaces `headingOffset`. The look
   * stays that of the source level, which `data-level` names.
   */
  headingsUnder?: number
  /**
   * The longest source the view parses, in characters. A longer source shows as plain text, unparsed: the inline parser is quadratic on
   * some input. Default `DEFAULT_MAX_LENGTH`.
   */
  maxLength?: number
  /** Draws a medium in place of the default, for example a placeholder that loads it on a click. Keep it stable (`useCallback`): a new function draws the view again. */
  renderMedia?: MarkdownMediaRenderer
  /** Links matches of a pattern in the text, for example ticket keys. Keep the object stable (`useMemo`): a new one draws the view again. */
  autoLink?: MarkdownAutoLink
  /**
   * With it the task boxes are enabled and report a click or Space: `from` is the offset of the `[` of the task marker in `value`,
   * `checked` the new state. The view stays controlled: a box changes when `value` changes.
   */
  onTaskToggle?: (task: MarkdownTaskToggle) => void
}

type MarkdownTaskToggle = { from: number; checked: boolean }

type Context = {
  source: string
  profile: MarkdownProfile
  labels: MarkdownViewLabels
  headingOffset: number
  /** The semantic level of every heading by the start of its node, with `headingsUnder`. */
  levels?: Map<number, number>
  /** The id prefix of this view, so two views on one page never share an id. */
  prefix: string
  /** The slug of every heading by the start of its node. */
  slugs: Map<number, string>
  /** Every slug of the document, for the fragment links of the view. */
  slugSet: Set<string>
  definitions: Map<string, MarkdownDefinition>
  /** The levels of nesting the render is in. One count for inline, list and block recursion, kept below `MAX_NESTING`. */
  depth: number
  /** The table cells drawn so far in the whole document, kept within `MAX_TABLE_CELLS`. */
  cells: number
  /** The headings the `toc` blocks walked so far in the whole document, kept within `MAX_TOC_ENTRIES`. */
  tocWork: number
  /** The Mermaid diagrams drawn so far in the whole document, kept within `MAX_DIAGRAMS`. */
  diagrams: number
  /** The headings of the document in order, built once per render for every `toc` block. */
  headings: MarkdownHeading[]
  /** The links the render is inside of: an image in a link stays an image, because a figure holds a button and a link may not hold one. */
  links: number
  renderMedia?: MarkdownMediaRenderer
  /** `autoLink` of the view; its pattern is a copy with the `g` flag. */
  autoLink?: MarkdownAutoLink
  /** `onTaskToggle` of the view; `from` is the offset in `source`. */
  onTaskToggle?: (task: MarkdownTaskToggle) => void
  /** `MarkdownInline`: a link to a medium is a plain link, without the preview. */
  noMedia?: boolean
  /** `MarkdownInline`: a further rule a link target must pass besides `isAllowedHref`; a target it rejects shows as its source. */
  allowHref?: (href: string) => boolean
}

/**
 * The host's own references. Each match of `pattern` in running text, and an inline code span that is one match as a whole, becomes a
 * link where `link` returns one with an allowed target (`isAllowedHref`). Never in code blocks, links, addresses or raw HTML.
 */
export type MarkdownAutoLink = { pattern: RegExp; link(match: string): { href: string; title?: string } | undefined }

// ---- Media --------------------------------------------------------------------------------------------------------------------

const MAIL = /^mailto:[^\s\\\x00-\x1f\x7f]+$/i
const FRAGMENT = /^#[^\s\\\x00-\x1f\x7f]+$/

/**
 * Whether `href` is a link target of the allow-list: http, https, mailto, a `#fragment` or a path of the application. It decides on the
 * decoded target: pass the destination through `linkTarget` first, or an entity such as `&#47;&#47;host` slips past the `//` rule.
 * The web and path part is the address rule of `media` (`isAllowedSrc`), so there is one rule for what the page may load or follow.
 */
export const isAllowedHref = (href: string): boolean => isAllowedSrc(href) || MAIL.test(href) || FRAGMENT.test(href)

/** What the view and the editor draw for an image or a link to a medium. */
export type MarkdownMedia = {
  /** True for `![alt](url)`, drawn as a figure; false for `[text](url)`, drawn as a link that opens the preview. */
  embed: boolean
  /** The decoded address; it passed `isAllowedSrc`. */
  src: string
  kind: MediaKind
  /** Names the preview: the file name of an image, the text of a link. */
  title: string
  /** The alt text of an image, the text of a link. */
  alt: string
  /** The visible caption: the title attribute of the node, on one line. Empty without one. */
  caption: string
  /** An image inside a link, set for `renderMedia` alone: what it returns stands inside an `a`, so it must hold no control. */
  linked?: boolean
}

/**
 * What a host draws for a medium that passed `isAllowedSrc`, or `undefined` for the default. `block` is true for a medium that is alone
 * in its paragraph: the result then stands between blocks, else inside a line of text. A medium the host replaces is not loaded.
 */
export type MarkdownMediaRenderer = (media: MarkdownMedia, block: boolean) => ReactNode | undefined

/** The last part of the path of an address, decoded, or the address when it has none. */
function fileName(src: string): string {
  const path = src.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, "").split(/[?#]/, 1)[0]!
  const last = path.slice(path.lastIndexOf("/") + 1)
  try {
    return decodeURIComponent(last) || src
  } catch {
    return last || src
  }
}

/**
 * The medium an `Image` or `Link` node stands for, or `undefined` when it is none: `target` (read through `linkOf`) must pass `isAllowedSrc`,
 * and a link needs a known `mediaKind`. An image of an unknown kind is an image: the extension of an address is no promise.
 * The view and the editor read a node through this function, so they never disagree on what is a medium.
 */
export function mediaOf(node: SyntaxNode, source: string, target: MarkdownDefinition): MarkdownMedia | undefined {
  const embed = node.name === "Image"
  if (!embed && node.name !== "Link") return undefined
  const kind = isAllowedSrc(target.href) ? (mediaKind(target.href) ?? (embed ? "image" : null)) : null
  if (!kind) return undefined
  const marks = node.getChildren("LinkMark")
  const alt = inlineText(node, source, marks[0]?.to, marks[1]?.from)
  return { embed, src: target.href, kind, title: embed ? fileName(target.href) : alt || fileName(target.href), alt, caption: normalizeCaption(target.title ?? "") }
}

type MediaHost = { open: (media: MarkdownMedia) => void; labels?: Partial<MediaLabels> }
const MediaContext = createContext<MediaHost | null>(null)

/**
 * Hosts the one preview dialog of the figures and media links below it. The view puts its whole text in it; the editor puts one widget in it.
 * `labels` are the texts of the media.
 */
export function MarkdownMediaHost({ labels, children }: { labels?: Partial<MediaLabels>; children: ReactNode }) {
  const [shown, setShown] = useState<{ media: MarkdownMedia; open: boolean } | null>(null)
  const host = useMemo<MediaHost>(() => ({ open: (media) => setShown({ media, open: true }), labels }), [labels])
  return (
    <MediaContext.Provider value={host}>
      {children}
      {shown && (
        <MediaPreview
          open={shown.open}
          onOpenChange={(open) => {
            if (!open) setShown((current) => current && { ...current, open: false })
          }}
          src={shown.media.src}
          kind={shown.media.kind}
          title={shown.media.title}
          alt={shown.media.alt || undefined}
          labels={labels}
        />
      )}
    </MediaContext.Provider>
  )
}

/** An image, a video or the first page of a PDF; a click opens the preview. `block` is for a medium that is alone in its paragraph. */
export function MarkdownFigure({ media, block }: { media: MarkdownMedia; block: boolean }) {
  const host = useContext(MediaContext)
  return (
    <MediaFigure
      src={media.src}
      kind={media.kind}
      alt={media.alt}
      caption={media.caption}
      title={media.title}
      inline={!block}
      labels={host?.labels}
      onOpen={host ? () => host.open(media) : undefined}
      className={block ? markdownClasses.image : undefined}
    />
  )
}

// A click that asks for the link itself, in a new tab or window, as a download or with the middle button, is left to the browser.
const opensPreview = (event: MouseEvent) => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey

/** A link to a medium: a real link, and a click without a modifier key opens the preview instead of following it. */
export function MarkdownMediaLink({ media, children }: { media: MarkdownMedia; children: ReactNode }) {
  const host = useContext(MediaContext)
  return (
    <a
      href={media.src}
      title={media.caption || undefined}
      aria-haspopup="dialog"
      rel={/^https?:/i.test(media.src) ? "noopener noreferrer" : undefined}
      className={markdownClasses.link}
      onClick={(event) => {
        if (!host || !opensPreview(event)) return
        event.preventDefault()
        host.open(media)
      }}
    >
      {children}
    </a>
  )
}

// ---- Text ---------------------------------------------------------------------------------------------------------------------

/**
 * Text with its line breaks. A soft break in a paragraph is a `<br>`, as in Obsidian with "Strict line breaks" off. White space around
 * a break is dropped, so the indent of a list item or the marker of a quote never shows.
 */
function text(value: string, key: number | string): ReactNode[] {
  const lines = value.split(/[ \t]*\r?\n[ \t]*/)
  return lines.flatMap((line, i) => (i === 0 ? [line] : [<br key={`${key}:${i}`} />, line]))
}

const RAW = new Set(["HTMLTag", "Comment", "ProcessingInstruction"])
const RAW_BLOCKS = new Set(["HTMLBlock", "CommentBlock", "ProcessingInstructionBlock"])

type Range = { from?: number; to?: number; literal?: boolean }

/** The inline content of a node, in source order: the text between the child nodes plus the elements the children stand for. */
function inline(node: SyntaxNode, ctx: Context, { from = node.from, to = node.to, literal = false }: Range = {}): ReactNode[] {
  // Beyond the budget the node shows as the source it was written in.
  if (ctx.depth >= MAX_NESTING) return text(ctx.source.slice(from, to), from)
  ctx.depth++
  try {
    return inlineContent(node, ctx, from, to, literal)
  } finally {
    ctx.depth--
  }
}

function inlineContent(node: SyntaxNode, ctx: Context, from: number, to: number, literal: boolean): ReactNode[] {
  const out: ReactNode[] = []
  let pending = ""
  let pendingFrom = from
  const flush = () => {
    if (pending) out.push(...(ctx.autoLink && !ctx.links ? autoLinked(pending, pendingFrom, ctx) : text(pending, pendingFrom)))
    pending = ""
  }
  let pos = from
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.to <= from) continue
    if (child.from >= to) break
    // A child that crosses the range (emphasis that opens in a callout title and closes in its body) shows as the text the range holds.
    if (child.from < from || child.to > to) {
      pending += ctx.source.slice(pos, Math.max(pos, child.from)) + rangeText(child, ctx.source, Math.max(from, child.from), Math.min(to, child.to), 0)
      pos = child.to
      continue
    }
    pending += ctx.source.slice(pos, Math.max(pos, child.from))
    pos = child.to
    // A mark is skipped. A bracket and a label of a link that does not resolve stay in the text as written.
    if (SYNTAX.test(child.name)) {
      if (literal && (child.name === "LinkMark" || child.name === "LinkLabel")) pending += ctx.source.slice(child.from, child.to)
      continue
    }
    flush()
    pendingFrom = pos
    out.push(...inlineNode(child, ctx))
  }
  pending += ctx.source.slice(pos, to)
  flush()
  return out
}

/** `inline` of a heading, a table cell or a task: no white space at either end. */
function trimmed(nodes: ReactNode[]): ReactNode[] {
  const result = [...nodes]
  if (typeof result[0] === "string") result[0] = result[0].trimStart()
  const last = result.length - 1
  if (typeof result[last] === "string") result[last] = (result[last] as string).trimEnd()
  return result.filter((n) => n !== "")
}

const slice = (node: SyntaxNode, ctx: Pick<Context, "source">) => ctx.source.slice(node.from, node.to)

/** `text` with the matches of `autoLink` as links. */
function autoLinked(value: string, key: number, ctx: Context): ReactNode[] {
  const out: ReactNode[] = []
  let done = 0
  for (const found of value.matchAll(ctx.autoLink!.pattern)) {
    const match = found[0]
    const link = match ? autoAnchor(match, match, `${key}@${found.index}`, ctx) : undefined
    if (!link) continue
    out.push(...text(value.slice(done, found.index), `${key}+${done}`), link)
    done = found.index + match.length
  }
  out.push(...text(value.slice(done), `${key}+${done}`))
  return out
}

/** The link the host gives for `match`, around `children`, or `undefined` when it gives none or one that is not allowed. */
function autoAnchor(match: string, children: ReactNode, key: number | string, ctx: Context): ReactNode | undefined {
  const found = ctx.autoLink!.link(match)
  return found && linkAllowed(found.href, ctx) ? anchor(found.href, found.title, children, key, ctx, true) : undefined
}

function anchor(href: string, title: string | undefined, children: ReactNode, key: number | string, ctx: Context, auto?: boolean) {
  const slug = href.startsWith("#") ? decodeFragment(href.slice(1)) : undefined
  // A fragment that names a heading of this view points at the prefixed id of that heading.
  const target = slug !== undefined && ctx.slugSet.has(slug) ? `#${ctx.prefix}-${slug}` : href
  // `noreferrer` matters for a link to another site only; a path and a fragment stay on this site.
  return (
    <a key={key} href={target} title={title} data-autolink={auto ? "" : undefined} rel={/^https?:/i.test(href) ? "noopener noreferrer" : undefined} className={markdownClasses.link}>
      {children}
    </a>
  )
}

function decodeFragment(fragment: string): string {
  try {
    return decodeURIComponent(fragment)
  } catch {
    return fragment
  }
}

function inlineNode(node: SyntaxNode, ctx: Context): ReactNode[] {
  const key = node.from
  switch (node.name) {
    case "Emphasis":
      return [<em key={key}>{inline(node, ctx)}</em>]
    case "StrongEmphasis":
      return [<strong key={key}>{inline(node, ctx)}</strong>]
    case "Strikethrough":
      return [<del key={key}>{inline(node, ctx)}</del>]
    case "Highlight":
      return [
        <mark key={key} className={markdownClasses.highlight}>
          {inline(node, ctx)}
        </mark>,
      ]
    case "InlineCode": {
      const marks = node.getChildren("CodeMark")
      const body = ctx.source.slice(marks[0]?.to ?? node.from, marks[marks.length - 1]?.from ?? node.to).replace(/\r?\n/g, " ")
      // One space on each side belongs to the delimiter, unless the code is all space.
      const code = /^ .*[^ ].* $/.test(body) ? body.slice(1, -1) : body
      const span = (
        <code key={key} className={markdownClasses.code}>
          {code}
        </code>
      )
      // A code span that is one match as a whole is a reference written as code: the link goes around it.
      const whole = !!ctx.autoLink && !ctx.links && !!code && code.matchAll(ctx.autoLink.pattern).next().value?.[0] === code
      return [(whole && autoAnchor(code, span, key, ctx)) || span]
    }
    case "HardBreak":
      return [<br key={key} />]
    case "Escape":
      return [decodeEscape(slice(node, ctx))]
    case "Entity":
      return [decodeEntity(slice(node, ctx))]
    case "Link": {
      const verbatim = slice(node, ctx)
      // In the basic profile `![a](b)` is not an image, so it reads as the text it is, not as the "!" of a link.
      const bang = node.prevSibling?.name !== "Escape" && ctx.source[node.from - 1] === "!"
      if (ctx.profile === "basic" && bang) return [verbatim]
      const target = linkOf(node, ctx.source, () => ctx.definitions)
      // A reference without a definition reads as the source: bracket, text and label.
      if (!target) return inline(node, ctx, { literal: true })
      if (!linkAllowed(target.href, ctx)) return [verbatim]
      // A link to a medium opens the preview (not in `MarkdownInline`); any other link is a link.
      const media = ctx.noMedia ? undefined : mediaOf(node, ctx.source, target)
      const own = media && replaced(ctx, media, false, key)
      if (own !== undefined) return [own]
      const marks = node.getChildren("LinkMark")
      ctx.links++
      let label: ReactNode[]
      try {
        label = inline(node, ctx, { from: marks[0]?.to, to: marks[1]?.from })
      } finally {
        ctx.links--
      }
      // A link with no text has the file name for its text: a link needs a name.
      return [media ? <MarkdownMediaLink key={key} media={media}>{media.alt.trim() ? label : media.title}</MarkdownMediaLink> : anchor(target.href, target.title, label, key, ctx)]
    }
    case "Image": {
      const target = linkOf(node, ctx.source, () => ctx.definitions)
      if (!target) return inline(node, ctx, { literal: true })
      const media = mediaOf(node, ctx.source, target)
      if (!media) return [slice(node, ctx)]
      // Inside a link the image stays an image: the link is the click.
      if (ctx.links > 0 && media.kind !== "image") return [media.alt || media.title]
      const own = replaced(ctx, ctx.links > 0 ? { ...media, linked: true } : media, false, key)
      if (own !== undefined) return [own]
      if (ctx.links > 0) return [<img key={key} src={media.src} alt={media.alt} title={target.title} loading="lazy" referrerPolicy="no-referrer" className={markdownClasses.image} />]
      return [<MarkdownFigure key={key} media={media} block={false} />]
    }
    case "Autolink": {
      const url = node.getChild("URL")
      return url ? bareLink(url, ctx) : [slice(node, ctx)]
    }
    case "URL":
      return bareLink(node, ctx)
    default:
      if (RAW.has(node.name)) return [slice(node, ctx)]
      return inline(node, ctx)
  }
}

/** The host's drawing of a medium, or `undefined` for the default. */
function replaced(ctx: Context, media: MarkdownMedia, block: boolean, key: number): ReactNode | undefined {
  const own = ctx.renderMedia?.(media, block)
  // Keyed by address as well: a host that remembers "load this one" must not carry that over to another address at the same place.
  return own === undefined ? undefined : <Fragment key={`${key}:${media.src}`}>{own}</Fragment>
}

function bareLink(url: SyntaxNode, ctx: Context): ReactNode[] {
  const shown = slice(url, ctx)
  const href = autolinkHref(shown)
  // Inside the text of a link the URL stays text: an `a` in an `a` is invalid HTML and the click would have two targets.
  if (ctx.links > 0) return [shown]
  return [linkAllowed(href, ctx) ? anchor(href, undefined, shown, url.from, ctx) : shown]
}

function linkAllowed(href: string, ctx: Context): boolean {
  return isAllowedHref(href) && (ctx.allowHref?.(href) ?? true)
}

// ---- Blocks -------------------------------------------------------------------------------------------------------------------

function CopyCodeButton({ code, labels }: { code: string; labels: MarkdownViewLabels }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = () => {
    // A refused write (no permission, no secure context) leaves the label as it is: nothing was copied, so nothing is confirmed.
    navigator.clipboard?.writeText(code).then(
      () => {
        setCopied(true)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setCopied(false), 2000)
      },
      () => {},
    )
  }
  return (
    <>
      <button
        type="button"
        onClick={copy}
        // It straddles the top edge of the block, in the margin above it: it covers no code and adds no height.
        className="absolute end-2 -top-3 rounded border border-border-strong bg-background px-2 py-0.5 text-xs text-text hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"
      >
        {copied ? labels.copied : labels.copyCode}
      </button>
      <span role="status" className="sr-only">
        {copied ? labels.copied : ""}
      </span>
    </>
  )
}

const ALIGN = { left: "text-start", center: "text-center", right: "text-end" } as const

function alignments(delimiter: SyntaxNode | null, ctx: Pick<Context, "source">): (keyof typeof ALIGN | undefined)[] {
  if (!delimiter) return []
  return slice(delimiter, ctx)
    .split("|")
    .map((cell) => cell.trim())
    .filter(Boolean)
    .map((cell) => (cell.startsWith(":") && cell.endsWith(":") ? "center" : cell.endsWith(":") ? "right" : cell.startsWith(":") ? "left" : undefined))
}

/**
 * The cells of a table row, one entry per column the row writes. Lezer emits no node for an empty cell, so the cells are found between
 * the pipes: a pipe closes the cell before it, and the pipe at the start or the end of a row opens or closes nothing.
 */
function rowCells(row: SyntaxNode): (SyntaxNode | null)[] {
  const cells: (SyntaxNode | null)[] = []
  let cell: SyntaxNode | null = null
  let atStart = true
  for (let child = row.firstChild; child; child = child.nextSibling) {
    if (child.name === "TableCell") cell = child
    else if (child.name === "TableDelimiter") {
      if (!(atStart && !cell)) cells.push(cell)
      cell = null
    }
    atStart = false
  }
  if (cell) cells.push(cell)
  return cells
}

const columnsOf = (node: SyntaxNode, align: readonly unknown[]): number => {
  const head = node.getChild("TableHeader")
  return head ? rowCells(head).length : align.length
}

/**
 * The cells a table draws, header included: every row is as wide as the header. This is what `MAX_TABLE_CELLS` counts, and the editor
 * counts it the same way.
 */
function tableCellCount(node: SyntaxNode, ctx: Pick<Context, "source">): number {
  return columnsOf(node, alignments(node.getChild("TableDelimiter"), ctx)) * (node.getChildren("TableRow").length + 1)
}

/** Whether the scroll box of a table is a tab stop. The editor says no: Tab leaves its text for the next control, and the caret reaches a table as source. */
export const TableTabStop = createContext(true)

/** The box a wide table scrolls in, with a tab stop so the keyboard scrolls it (as it does a long code line). */
function TableScroll({ children }: { children: ReactNode }) {
  return (
    <div tabIndex={useContext(TableTabStop) ? 0 : -1} className={markdownClasses.tableScroll}>
      {children}
    </div>
  )
}

/** A table as GFM draws it: every row has as many cells as the header, a short row is padded and the cells beyond the header are dropped. */
function table(node: SyntaxNode, ctx: Context): ReactNode {
  const align = alignments(node.getChild("TableDelimiter"), ctx)
  const head = node.getChild("TableHeader")
  const columns = columnsOf(node, align)
  // Padding makes columns x rows cells from a source of columns + rows, and a document may hold many tables: one budget for all of them.
  // A table beyond it shows as written, never in part. Its lines are the rows without the markers of a quote or a list around it.
  const cellCount = tableCellCount(node, ctx)
  if (!tableFits(ctx.cells, cellCount)) {
    const lines: string[] = []
    for (let child = node.firstChild; child; child = child.nextSibling) if (!child.name.endsWith("Mark")) lines.push(slice(child, ctx))
    return (
      <p key={node.from} className={markdownClasses.plain}>
        {lines.join("\n")}
      </p>
    )
  }
  ctx.cells += cellCount
  const row = (r: SyntaxNode, header: boolean) => {
    const cells = rowCells(r)
    return (
      <tr key={r.from}>
        {Array.from({ length: columns }, (_, i) => {
          const cell = cells[i] ?? null
          const className = cn(header ? markdownClasses.tableHead : markdownClasses.tableCell, align[i] && ALIGN[align[i]])
          const content = cell ? trimmed(inline(cell, ctx)) : null
          return header ? (
            <th key={i} scope="col" className={className}>
              {content}
            </th>
          ) : (
            <td key={i} className={className}>
              {content}
            </td>
          )
        })}
      </tr>
    )
  }
  return (
    <TableScroll key={node.from}>
      <table className={markdownClasses.table}>
        {head && <thead>{row(head, true)}</thead>}
        <tbody>{node.getChildren("TableRow").map((r) => row(r, false))}</tbody>
      </table>
    </TableScroll>
  )
}

const hasBlankLine = (gap: string) => /\n[ \t>]*\n/.test(gap)

/** A list is loose when a blank line separates two items or two blocks of one item. Only a loose list wraps its text in paragraphs. */
function isLoose(list: SyntaxNode, ctx: Context): boolean {
  let previous: SyntaxNode | null = null
  for (let item = list.firstChild; item; item = item.nextSibling) {
    if (item.name !== "ListItem") continue
    if (previous && hasBlankLine(ctx.source.slice(previous.to, item.from))) return true
    previous = item
    let block: SyntaxNode | null = null
    for (let child = item.firstChild; child; child = child.nextSibling) {
      if (SYNTAX.test(child.name)) continue
      if (block && hasBlankLine(ctx.source.slice(block.to, child.from))) return true
      block = child
    }
  }
  return false
}

function listItem(item: SyntaxNode, ctx: Context, tight: boolean): ReactNode {
  return (
    <li key={item.from} className={item.getChild("Task") ? markdownClasses.task : undefined}>
      {blocks(item, ctx, tight, (child) => {
        const marker = child.name === "Task" ? child.getChild("TaskMarker") : null
        if (!marker) return undefined
        const toggle = ctx.onTaskToggle
        const content = trimmed(inline(child, ctx, { from: marker.to }))
        return (
          <label key={child.from} className={markdownClasses.taskLabel}>
            <input
              type="checkbox"
              checked={/[xX]/.test(slice(marker, ctx))}
              disabled={!toggle}
              onChange={toggle && ((event) => toggle({ from: marker.from, checked: event.target.checked }))}
              aria-label={toggle && !content.length ? (ctx.labels.task ?? "Task") : undefined}
              className="accent-brand"
            />
            <span>{content}</span>
          </label>
        )
      })}
    </li>
  )
}

/** The lists around a list in the document, of either kind: 0 for a list at the top. */
function listLevel(node: SyntaxNode): number {
  let level = 0
  for (let parent = node.parent; parent; parent = parent.parent) if (parent.name === "BulletList" || parent.name === "OrderedList") level++
  return level
}

function list(node: SyntaxNode, ctx: Context): ReactNode {
  const tight = !isLoose(node, ctx)
  const items = node.getChildren("ListItem").map((item) => listItem(item, ctx, tight))
  if (node.name === "BulletList") {
    return (
      <ul key={node.from} className={cn(markdownClasses.list, markdownClasses.bulletList[listLevel(node) % markdownClasses.bulletList.length])}>
        {items}
      </ul>
    )
  }
  const mark = node.firstChild?.getChild("ListMark")
  const start = mark ? parseInt(slice(mark, ctx), 10) : 1
  return (
    <ol key={node.from} start={start === 1 ? undefined : start} className={cn(markdownClasses.list, markdownClasses.orderedList)}>
      {items}
    </ol>
  )
}

function heading(node: SyntaxNode, ctx: Context): ReactNode {
  const { level, from, to } = headingRange(node, ctx.source)
  const semantic = Math.min(6, ctx.levels?.get(node.from) ?? Math.max(1, level + ctx.headingOffset))
  const slug = ctx.slugs.get(node.from)
  return createElement(
    `h${semantic}`,
    { key: node.from, id: slug === undefined ? undefined : `${ctx.prefix}-${slug}`, 'data-level': level, className: markdownClasses.heading[headingLook(level, ctx.profile)] },
    inline(node, ctx, { from, to }),
  )
}

/** The semantic level of each heading under one of level `under`: its depth among the headings before it that rank above it. */
function nestedLevels(headings: readonly MarkdownHeading[], under: number): Map<number, number> {
  const open: number[] = []
  return new Map(
    headings.map(({ node, level }) => {
      while (open.length > 0 && open[open.length - 1]! >= level) open.pop()
      open.push(level)
      return [node.from, under + open.length]
    }),
  )
}

/** Source shown as text: a raw HTML block, a footnote definition, any block the dialect does not know. */
const sourceBlock = (node: SyntaxNode, ctx: Context): ReactNode => (
  <p key={node.from} className={markdownClasses.paragraph}>
    {text(slice(node, ctx), node.from)}
  </p>
)

/**
 * A table of contents: the given headings as links to their ids under `prefix`, nested by level. Its title is the `title` option, else
 * `labels.tocTitle`; an empty `title` shows none. `MarkdownView` draws a `toc` block with it, over the one outline of its render; the
 * editor draws its widget with it, over the outline of the document.
 */
function TocBlock({ headings, options, prefix, labels }: { headings: readonly MarkdownHeading[]; options: MarkdownToc; prefix: string; labels: Pick<MarkdownViewLabels, "tocTitle"> }) {
  const classes = markdownClasses.toc
  const List = options.style === "nestedOrderedList" ? "ol" : "ul"
  const items = (list: TocItem[]): ReactNode => (
    <List className={cn(classes.list, List === "ol" ? classes.numbers : classes.bullets)}>
      {list.map(({ heading, children }) => (
        <li key={heading.node.from}>
          <a href={`#${prefix}-${heading.slug}`} className={markdownClasses.link}>
            {heading.text}
          </a>
          {children.length > 0 && items(children)}
        </li>
      ))}
    </List>
  )
  const tree = tocTree(headings, options.minLevel, options.maxLevel)
  const title = options.title ?? labels.tocTitle
  return (
    <div className={classes.root}>
      {title && <div className={classes.title}>{title}</div>}
      {tree.length > 0 && items(tree)}
    </div>
  )
}

/** The icon of a callout; a decoration, the title names the callout. */
function CalloutIcon({ colour }: { colour: MarkdownCallout["colour"] }) {
  return (
    <svg {...calloutIconProps} className={markdownClasses.callout.icon}>
      {calloutIconShapes[colour].map(([tag, attributes], i) => createElement(tag, { key: i, ...attributes }))}
    </svg>
  )
}

/**
 * A callout: a quote whose first line is `[!type] Title`. A note region named by its title; the title shows the type name without a
 * written one. A fold mark is ignored, the callout is always open. The rest of the first paragraph and every further block are the body.
 */
function callout(node: SyntaxNode, found: MarkdownCallout, ctx: Context): ReactNode {
  const first = firstParagraph(node)!
  const classes = markdownClasses.callout
  const titleId = `${ctx.prefix}-callout-${node.from}`
  const title = found.titleTo > found.titleFrom ? trimmed(inline(first, ctx, { from: found.titleFrom, to: found.titleTo })) : found.title
  return (
    <div key={node.from} role="note" aria-labelledby={titleId} className={cn(classes.root, classes[found.colour].box)}>
      <div id={titleId} className={cn(classes.head, classes[found.colour].title)}>
        <CalloutIcon colour={found.colour} />
        <span>{title}</span>
      </div>
      <div className={classes.body}>
        {blocks(node, ctx, false, (child) => {
          if (child.name !== "Paragraph" || child.from !== first.from) return undefined
          return found.bodyFrom < first.to && <p key={first.from} className={markdownClasses.paragraph}>{trimmed(inline(first, ctx, { from: found.bodyFrom }))}</p>
        })}
      </div>
    </div>
  )
}

/**
 * The image that is all a paragraph holds, or `undefined`. Such an image is a block of its own: a figure cannot stand in a `<p>`. An image in
 * a sentence is drawn inline, without a caption block (see `MediaFigure`).
 */
export function soleImage(paragraph: SyntaxNode, source: string): SyntaxNode | undefined {
  let only: SyntaxNode | undefined
  let position = paragraph.from
  for (let child = paragraph.firstChild; child; child = child.nextSibling) {
    if (only || child.name !== "Image" || source.slice(position, child.from).trim()) return undefined
    only = child
    position = child.to
  }
  return only && !source.slice(position, paragraph.to).trim() ? only : undefined
}

function block(node: SyntaxNode, ctx: Context, tight: boolean): ReactNode {
  switch (node.name) {
    case "Paragraph": {
      const image = soleImage(node, ctx.source)
      const target = image && linkOf(image, ctx.source, () => ctx.definitions)
      const media = image && target ? mediaOf(image, ctx.source, target) : undefined
      if (media) {
        const own = replaced(ctx, media, true, node.from)
        return own !== undefined ? own : <MarkdownFigure key={node.from} media={media} block />
      }
      const content = inline(node, ctx)
      return tight ? (
        <Fragment key={node.from}>{content}</Fragment>
      ) : (
        <p key={node.from} className={markdownClasses.paragraph}>
          {content}
        </p>
      )
    }
    case "Blockquote": {
      const found = calloutOf(node, ctx.source)
      if (found) return callout(node, found, ctx)
      return (
        <blockquote key={node.from} className={markdownClasses.blockquote}>
          {blocks(node, ctx, false)}
        </blockquote>
      )
    }
    case "BulletList":
    case "OrderedList":
      return list(node, ctx)
    case "FencedCode":
    case "CodeBlock": {
      const options = tocOf(node, ctx.source)
      if (options && tocFits(ctx.tocWork, ctx.headings.length)) {
        ctx.tocWork += ctx.headings.length
        return <TocBlock key={node.from} headings={ctx.headings} options={options} prefix={ctx.prefix} labels={ctx.labels} />
      }
      const code = codeText(node, ctx.source)
      const language = codeLanguage(node, ctx.source)
      // A diagram over the budget, one with nothing in it, and one that asks the library to load an address show as the code block they
      // are written as. The last is decided here, before Mermaid sees the source.
      if (language === "mermaid" && diagramFits(code, ctx.diagrams)) {
        ctx.diagrams++
        return <MermaidDiagram key={node.from} source={code} labels={{ loading: ctx.labels.diagramLoading, error: ctx.labels.diagramError }} />
      }
      return (
        <div key={node.from} className="relative">
          <pre tabIndex={0} className={markdownClasses.codeBlock}>
            <code className={language ? `language-${language}` : undefined}>{code}</code>
          </pre>
          <CopyCodeButton code={code} labels={ctx.labels} />
        </div>
      )
    }
    case "HorizontalRule":
      return <hr key={node.from} className={markdownClasses.rule} />
    case "Table":
      return table(node, ctx)
    case "FrontMatter":
      return null
    case "LinkReference":
      return isFootnoteDefinition(node, ctx) ? sourceBlock(node, ctx) : null
    default:
      if (/^(ATX|Setext)Heading[1-6]$/.test(node.name)) return heading(node, ctx)
      return RAW_BLOCKS.has(node.name) || !SYNTAX.test(node.name) ? sourceBlock(node, ctx) : null
  }
}

/** The blocks inside `parent`. `special` may draw a child itself (a task) and returns `undefined` for every other one. */
function blocks(parent: SyntaxNode, ctx: Context, tight: boolean, special?: (child: SyntaxNode) => ReactNode): ReactNode[] {
  // Beyond the budget a quote or a list item shows as the source it was written in.
  if (ctx.depth >= MAX_NESTING) return [sourceBlock(parent, ctx)]
  ctx.depth++
  try {
    const out: ReactNode[] = []
    for (let child = parent.firstChild; child; child = child.nextSibling) {
      if (SYNTAX.test(child.name)) continue
      out.push(special?.(child) ?? block(child, ctx, tight))
    }
    return out
  } finally {
    ctx.depth--
  }
}

/** The offset in `value` of the offset `at` of its form with LF line breaks, which the view parses. */
function offsetInValue(value: string, at: number): number {
  let offset = 0
  for (let pos = 0; pos < at; pos++, offset++) if (value[offset] === "\r" && value[offset + 1] === "\n") offset++
  return offset
}

/**
 * Obsidian Markdown as semantic HTML. React draws every node, so raw HTML shows as text and nothing sets `innerHTML`. A link needs an
 * allowed target (`isAllowedHref`) and an image an allowed source (`isAllowedSrc`); any other shows its source as text.
 * Wikilinks, embeds, footnotes, math and `%%comment%%` are not part of the dialect and stay text.
 */
function MarkdownView({ value, labels, profile = "document", headingOffset = 0, headingsUnder, maxLength = DEFAULT_MAX_LENGTH, renderMedia, autoLink, onTaskToggle, className, ...props }: MarkdownViewProps) {
  const prefix = useId()
  const tooLong = value.length > maxLength
  // Only the text and the profile cost a parse; `labels` is usually a new object on every render of the host.
  const parsed = useMemo(() => {
    if (tooLong) return null
    const source = value.replace(/\r\n?/g, "\n")
    try {
      const tree = obsidianParser(profile).parse(source)
      const headings = outline(tree, source)
      return {
        tree,
        source,
        value,
        slugs: new Map(headings.map((h) => [h.node.from, h.slug])),
        slugSet: new Set(headings.map((h) => h.slug)),
        headings,
        definitions: definitions(tree, source),
      }
    } catch (error) {
      // Lezer builds the tree by recursion: a source nested tens of thousands of levels deep overflows its stack. It shows as text.
      if (error instanceof RangeError) return null
      throw error
    }
  }, [value, profile, tooLong])
  // The element tree is made once too: a host that renders again with the same text pays neither the parse nor the walk. The labels
  // enter by their texts, because `labels` is usually a new object on every render of the host.
  const { copyCode, copied, tocTitle, diagramLoading, diagramError, task } = labels
  // A host usually passes a new function on every render: it is read at the click, and only its presence draws the view again.
  const toggle = useRef(onTaskToggle)
  toggle.current = onTaskToggle
  const toggles = !!onTaskToggle
  const content = useMemo(() => {
    if (!parsed) return null
    const report = ({ from, checked }: MarkdownTaskToggle) => toggle.current?.({ from: offsetInValue(parsed.value, from), checked })
    // A copy of the pattern with the `g` flag: the `lastIndex` of the host's pattern stays untouched.
    const auto: MarkdownAutoLink | undefined = autoLink && {
      pattern: new RegExp(autoLink.pattern, `${autoLink.pattern.flags.replace(/[gy]/g, "")}g`),
      link: (match) => autoLink.link(match),
    }
    return blocks(parsed.tree.topNode, { ...parsed, profile, labels: { copyCode, copied, tocTitle, diagramLoading, diagramError, task }, headingOffset, levels: headingsUnder === undefined ? undefined : nestedLevels(parsed.headings, headingsUnder), prefix, renderMedia, autoLink: auto, onTaskToggle: toggles ? report : undefined, depth: 0, cells: 0, tocWork: 0, diagrams: 0, links: 0 }, false)
  }, [parsed, profile, headingOffset, headingsUnder, prefix, renderMedia, autoLink, toggles, copyCode, copied, tocTitle, diagramLoading, diagramError, task])
  return (
    <div className={cn(markdownClasses.root, className)} {...props}>
      <MarkdownMediaHost labels={labels.media}>{content ?? <p className={markdownClasses.plain}>{value}</p>}</MarkdownMediaHost>
    </div>
  )
}

/** Block labels for `MarkdownInline`: it draws no block, so none of them shows. */
const NO_BLOCK_LABELS: MarkdownViewLabels = { copyCode: "", copied: "", tocTitle: "", diagramLoading: "", diagramError: "" }

/**
 * A short message as inline Markdown in a `span`: links, emphasis, inline code and line breaks. A block (heading, list, quote, table, code
 * block) shows as the source it was written in, and paragraphs join with a space, so a message stays one run of text. A link needs an
 * allowed target (`isAllowedHref`), else it shows as its source; `![a](b)` is no image (profile `basic`). The text of the span is the
 * readable message without Markdown syntax, so an `aria-describedby` on it reads well. `allowHref` is a further rule for every link
 * target (inline, reference, shortcut, `<…>` autolink, bare URL, `www.`, e-mail), applied after `isAllowedHref`: a target it rejects
 * shows as its source. A host that shows untrusted text passes a strict rule, e.g. paths of the application and fragments only;
 * the host is responsible for that rule rejecting `//host`, `/\host` and control characters.
 */
function MarkdownInline({ value, allowHref, className, ...props }: Omit<React.ComponentProps<"span">, "children"> & { value: string; allowHref?: (href: string) => boolean }) {
  const prefix = useId()
  const content = useMemo(() => {
    if (value.length > DEFAULT_MAX_LENGTH) return null
    const source = value.replace(/\r\n?/g, "\n")
    try {
      const tree = obsidianParser("basic").parse(source)
      const ctx: Context = {
        source,
        profile: "basic",
        labels: NO_BLOCK_LABELS,
        headingOffset: 0,
        prefix,
        slugs: new Map(),
        slugSet: new Set(),
        definitions: definitions(tree, source),
        depth: 0,
        cells: 0,
        tocWork: 0,
        diagrams: 0,
        headings: [],
        links: 0,
        noMedia: true,
        allowHref,
      }
      const out: ReactNode[] = []
      for (let child = tree.topNode.firstChild; child; child = child.nextSibling) {
        if (SYNTAX.test(child.name)) continue
        if (child.name === "LinkReference" && !isFootnoteDefinition(child, ctx)) continue
        if (out.length > 0) out.push(" ")
        out.push(<Fragment key={child.from}>{child.name === "Paragraph" ? trimmed(inline(child, ctx)) : slice(child, ctx)}</Fragment>)
      }
      return out
    } catch (error) {
      if (error instanceof RangeError) return null
      throw error
    }
  }, [value, prefix, allowHref])
  // A message that is only a link definition has nothing to show.
  if (content?.length === 0) return null
  return (
    <span className={cn("wrap-anywhere", className)} {...props}>
      {content ?? value}
    </span>
  )
}

/** A definition shows nothing. A footnote definition (`[^1]: …`) is not one: it stays text. */
function isFootnoteDefinition(node: SyntaxNode, ctx: Pick<Context, "source">): boolean {
  const label = node.getChild("LinkLabel")
  return label !== null && referenceKey(slice(label, ctx)).startsWith("^")
}

export { MarkdownInline, MarkdownView, tableCellCount, TocBlock }
export type { MarkdownViewLabels, MarkdownViewProps }
