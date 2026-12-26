import type { SyntaxNode, Tree } from "@lezer/common"

import { definitions, destinationOf, formatCaption, normalizeCaption, parseCaption, shapeOf, inlineText, linkOf, linkTarget, mediaOf, type MarkdownDefinition, type MarkdownMedia } from "@/components/markdown/markdown"
import { isAllowedSrc, mediaKind, type MediaKind } from "@/components/media/media"

import { escapeMarkdownLinkLabel, formatMarkdownDestination } from "./markdown-commands"

/**
 * The media of a field, editor side: the adapter a host passes, and the pure functions that read and rewrite the references of a medium in
 * the text. A reference is an `Image` or a `Link` node of the syntax tree whose address (written in place or in a definition) is the URL of
 * the medium; no pattern runs over the text.
 */

/** One medium of the field, as the host stores it. */
export type MarkdownMedium = {
  id: string
  url: string
  /** The file name the author gives, with its extension. */
  title: string
  /** The alt text, short, for a screen reader. May be empty. */
  alt: string
  /** The visible caption. May be empty. */
  caption: string
  kind: MediaKind
  mimeType: string
  size?: number
}

export type MarkdownMediaMeta = { title: string; alt: string; caption: string }

/** What a long call gets: `signal` aborts it (cancel, close of the dialog, unmount), `onProgress` takes a fraction from 0 to 1. */
export type MarkdownMediaTransfer = { signal: AbortSignal; onProgress: (fraction: number) => void }

export type MarkdownMediaOperation = "upload" | "update" | "replace" | "remove"

/**
 * The media of one field. The host owns storage, access, the checks on the server and the cleanup; the editor owns no list of its own.
 * `items` and `status` are controlled: after a call the host passes the new list.
 */
export type MarkdownMediaAdapter = {
  /** The media of this field. */
  items: readonly MarkdownMedium[]
  /** Default `ready`. `loading` and `error` show the matching state in the list. */
  status?: "ready" | "loading" | "error"
  /** With it, the error state of the list offers "retry". */
  onRetry?: () => void
  /** The `accept` of the file input, default `image/*,video/*,application/pdf`. Checked in the browser only: the server checks again. */
  accept?: string
  /** The size limit in bytes, checked in the browser before the upload. The server checks again. */
  maxSize?: number
  upload: (file: File, meta: MarkdownMediaMeta, transfer: MarkdownMediaTransfer) => Promise<MarkdownMedium>
  /** Without it, the list offers no edit. */
  update?: (id: string, meta: MarkdownMediaMeta) => Promise<MarkdownMedium>
  /** Without it, no replace. Same kind only; resolves with the medium under its new URL (the id may be new). */
  replace?: (id: string, file: File, transfer: MarkdownMediaTransfer) => Promise<MarkdownMedium>
  /** Without it, no delete. Takes the medium out of this field; the host deletes the file once no saved version names its URL. */
  remove?: (id: string) => Promise<void>
  onError?: (error: unknown, operation: MarkdownMediaOperation, file?: File) => void
}

export const DEFAULT_ACCEPT = "image/*,video/*,application/pdf"

// ---- Reading --------------------------------------------------------------------------------------------------------------------

/** One `Image` or `Link` node that points at a URL. */
export type MediaUse = {
  node: SyntaxNode
  embed: boolean
  /** The text between `[` and `]`: the alt text of an image, the label of a link. */
  label: { from: number; to: number }
  /** True when the address is written in place; false for a reference, whose address and caption stand in the definition. */
  inPlace: boolean
}

/** Every reference of a document by decoded URL, read in one walk over the tree. */
export type MediaReferences = {
  uses: ReadonlyMap<string, readonly MediaUse[]>
  /** The link reference definitions by decoded URL. */
  definitions: ReadonlyMap<string, readonly SyntaxNode[]>
  /** What the view draws for the first reference of a URL that is a medium (`mediaOf`): the source of an "unknown" row. */
  media: ReadonlyMap<string, MarkdownMedia>
}

function push<T>(map: Map<string, T[]>, key: string, value: T) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

/** Reads every image, link and definition of the document with the address it stands for. */
export function mediaReferences(tree: Tree, source: string): MediaReferences {
  const uses = new Map<string, MediaUse[]>()
  const defs = new Map<string, SyntaxNode[]>()
  const media = new Map<string, MarkdownMedia>()
  let table: Map<string, MarkdownDefinition> | null = null
  const lookup = () => (table ??= definitions(tree, source))
  tree.iterate({
    enter(ref) {
      if (ref.name === "LinkReference") {
        const url = ref.node.getChild("URL")
        if (url) push(defs, linkTarget(source.slice(url.from, url.to)), ref.node)
        return false
      }
      if (ref.name !== "Image" && ref.name !== "Link") return
      const node = ref.node
      const target = linkOf(node, source, lookup)
      if (!target?.href) return
      const marks = node.getChildren("LinkMark")
      const open = marks[0]
      const close = marks.find((mark) => source.slice(mark.from, mark.to) === "]")
      if (!open || !close) return
      push(uses, target.href, { node, embed: ref.name === "Image", label: { from: open.to, to: close.from }, inPlace: marks.some((mark) => source.slice(mark.from, mark.to) === "(") })
      if (!media.has(target.href)) {
        const found = mediaOf(node, source, target)
        if (found) media.set(target.href, found)
      }
    },
  })
  return { uses, definitions: defs, media }
}

/** How many images and links point at `url`. */
export const referenceCount = (references: MediaReferences, url: string): number => references.uses.get(url)?.length ?? 0

// ---- Writing --------------------------------------------------------------------------------------------------------------------

/** A change of the source, relative to the source the references were read from. */
export type SourceChange = { from: number; to: number; insert: string }

/** An alt text or title for the brackets of a reference: the link escapes, and `<` and `&`, so no raw HTML and no entity starts in it. */
const labelText = (value = ""): string => escapeMarkdownLinkLabel(value).replace(/[<&]/g, "\\$&")

/**
 * A text that reads back as itself and nothing else: every ASCII punctuation character is escaped with a backslash, so no `<`, `*`, `[`, `&`
 * or `:` starts markup, an entity or an autolink; a line break or tab becomes a space and any other control character goes. The text a
 * removed image leaves inside a link to elsewhere uses it: alt text and file name come decoded from the source.
 */
export function inertText(value = ""): string {
  return value.replace(/[\t\n\r]/g, " ").replace(/[\x00-\x1f\x7f]/g, "").replace(/[!-\/:-@[-`{-~]/g, "\\$&")
}

const destination = (url: string, caption: string) => {
  const title = formatCaption(caption)
  return `(${formatMarkdownDestination(url)}${title ? ` ${title}` : ""})`
}

/**
 * `![alt](url "caption")`. Alt text, address and caption are escaped for their place. `null` for an address `writableAddress` refuses: the
 * writers of this module are the only way an address enters the text, so none of them writes a refused one.
 */
export const embedMarkdown = (url: string, meta: Pick<MarkdownMediaMeta, "alt" | "caption">): string | null =>
  writableAddress(url) ? `![${labelText(meta.alt)}]${destination(url, meta.caption)}` : null

/** `[title](url "caption")`, or `null` for a refused address. */
export const linkMarkdown = (url: string, meta: Pick<MarkdownMediaMeta, "title" | "caption">): string | null =>
  writableAddress(url) ? `[${labelText(meta.title)}]${destination(url, meta.caption)}` : null

/** The address a reader takes from the written destination of `url`, or `null` when it is not allowed (`data:`, a script, a host-relative `//`). */
export function writableAddress(url: string): string | null {
  const read = linkTarget(formatMarkdownDestination(url))
  return read && read === url && isAllowedSrc(read) ? read : null
}

/**
 * The changes that give the references of `url` the new texts of the medium: the alt text of each image, the caption of each reference (in
 * place or in its definition) and the label of each link that says the old title. When the captions together would change the text outside
 * the titles (a caption with a backtick after an open code span, for example), no caption is written and `onCaptionRefused` is called; the
 * other changes stay. Two parses of the document at most, whatever the number of references.
 */
export function metaChanges(
  references: MediaReferences,
  source: string,
  url: string,
  previous: MarkdownMediaMeta,
  next: MarkdownMediaMeta,
  onCaptionRefused?: () => void,
): SourceChange[] {
  const changes: SourceChange[] = []
  for (const use of references.uses.get(url) ?? []) {
    const text = inlineText(use.node, source, use.label.from, use.label.to)
    if (use.embed && text !== next.alt) changes.push({ ...use.label, insert: labelText(next.alt) })
    // A link whose text holds an image anywhere (`[![a](U)](U)`, `[*![a](U)*](U)`) keeps its text: the image is rewritten on its own.
    if (!use.embed && !holdsImage(use.node) && text === previous.title && next.title !== previous.title) changes.push({ ...use.label, insert: labelText(next.title) })
  }
  const nodes = [...(references.uses.get(url) ?? []).filter((use) => use.inPlace).map((use) => use.node), ...(references.definitions.get(url) ?? [])]
  const captions = captionChanges(nodes, source, next.caption)
  if (!captions) onCaptionRefused?.()
  return sorted([...changes, ...(captions ?? [])])
}

/**
 * The caption changes of many nodes with one check of the shape: all are written and the document is parsed once with them. `null` when that
 * changes the shape: a search for the node at fault would parse the document again per node, which a hostile text makes take minutes.
 */
function captionChanges(nodes: readonly SyntaxNode[], source: string, caption: string): SourceChange[] | null {
  const wanted = normalizeCaption(caption)
  const formatted = formatCaption(caption)
  const changes: SourceChange[] = []
  for (const node of nodes) {
    const url = destinationOf(node, source)
    if (!url || parseCaption(node, source) === wanted) continue
    const title = node.getChild("LinkTitle")
    changes.push(!title ? { from: url.to, to: url.to, insert: ` ${formatted}` } : formatted ? { from: title.from, to: title.to, insert: formatted } : { from: url.to, to: title.to, insert: "" })
  }
  return !changes.length || shapeOf(applyChanges(source, changes)) === shapeOf(source) ? changes : null
}

/** The node, or its whole line when nothing else stands on it (the line break goes with it). */
function extent(source: string, from: number, to: number): { from: number; to: number } {
  const start = source.lastIndexOf("\n", from - 1) + 1
  const lineEnd = source.indexOf("\n", to)
  const end = lineEnd < 0 ? source.length : lineEnd
  if (source.slice(start, from).trim() || source.slice(to, end).trim()) return { from, to }
  if (lineEnd >= 0) {
    // A blank line on both sides: one of them goes too, so the paragraphs around keep one blank line between them.
    const next = source.indexOf("\n", end + 1)
    const blankBefore = start === 0 || !source.slice(source.lastIndexOf("\n", start - 2) + 1, start - 1).trim()
    const blankAfter = !source.slice(end + 1, next < 0 ? source.length : next).trim()
    return { from: start, to: blankBefore && blankAfter && next >= 0 ? next + 1 : end + 1 }
  }
  return { from: start > 0 ? start - 1 : start, to: end }
}

/** The changes that take every reference of `url` out of the text: an image or a link with its label, and the definitions of the URL. */
export function removeChanges(references: MediaReferences, source: string, url: string): SourceChange[] {
  const uses = references.uses.get(url) ?? []
  const removed = new Set(uses.map((use) => use.node.from))
  // An image inside a link to another address (a manual, a page) leaves its alt text, or the file name, as the text of that link: the link
  // stays, and never empty. Inside a link to the removed medium itself the image goes with the link.
  const replaced: SourceChange[] = []
  const nodes: SyntaxNode[] = []
  for (const use of uses) {
    // An image inside another reference to the same file (in its alt text or its link) goes with that reference.
    if (insideRemoved(use.node, removed)) continue
    const link = use.embed ? enclosingLink(use.node) : null
    if (link && !removed.has(link.from)) {
      const text = inlineText(use.node, source, use.label.from, use.label.to) || fileName(url)
      replaced.push({ from: use.node.from, to: use.node.to, insert: inertText(text) })
    } else nodes.push(use.node)
  }
  nodes.push(...(references.definitions.get(url) ?? []))
  nodes.sort((a, b) => a.from - b.from || b.to - a.to)
  // An image inside a link to the same URL lies in the range of the link. Ranges with only blank space between them on one line merge, so a
  // line that holds nothing but references goes as a whole and no change overlaps another.
  const merged: { from: number; to: number }[] = []
  for (const node of nodes) {
    const last = merged[merged.length - 1]
    if (last && (node.from <= last.to || /^[ \t]*$/.test(source.slice(last.to, node.from)))) last.to = Math.max(last.to, node.to)
    else merged.push({ from: node.from, to: node.to })
  }
  const changes: SourceChange[] = []
  for (const range of merged.map((range) => extent(source, range.from, range.to))) {
    const last = changes[changes.length - 1]
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to)
    else changes.push({ ...range, insert: "" })
  }
  return sorted([...changes, ...replaced])
}

/** Whether an `Image` or `Link` around the node starts at one of the `removed` positions. */
function insideRemoved(node: SyntaxNode, removed: ReadonlySet<number>): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) if ((parent.name === "Image" || parent.name === "Link") && removed.has(parent.from)) return true
  return false
}

/** The nearest `Link` around a node, or `null`. */
function enclosingLink(node: SyntaxNode): SyntaxNode | null {
  for (let parent = node.parent; parent; parent = parent.parent) if (parent.name === "Link") return parent
  return null
}

/** The last part of the path of an address, decoded: the text a medium leaves behind when it has no alt text. */
function fileName(url: string): string {
  const last = url.split(/[?#]/, 1)[0]!.split("/").pop() || url
  try {
    return decodeURIComponent(last)
  } catch {
    return last
  }
}

/** The changes that point every reference of `previous` at `next` (none for a refused `next`): the address written in place and the address of each definition. */
export function urlChanges(references: MediaReferences, source: string, previous: string, next: string): SourceChange[] {
  if (!writableAddress(next)) return []
  const written = formatMarkdownDestination(next)
  const nodes = [...(references.uses.get(previous) ?? []).filter((use) => use.inPlace).map((use) => use.node), ...(references.definitions.get(previous) ?? [])]
  const changes: SourceChange[] = []
  for (const node of nodes) {
    const url = destinationOf(node, source)
    if (url) changes.push({ from: url.from, to: url.to, insert: written })
  }
  return sorted(changes)
}

/**
 * The changes in order, without one that overlaps a change kept before it. CodeMirror would apply overlapping changes one into the other and
 * break the text around them; a change that cannot stand alone is dropped instead.
 */
function sorted(changes: SourceChange[]): SourceChange[] {
  changes.sort((a, b) => a.from - b.from || b.to - a.to)
  const kept: SourceChange[] = []
  for (const change of changes) {
    const last = kept[kept.length - 1]
    if (!last || change.from >= last.to) kept.push(change)
    // Of two overlapping changes the one that contains the other would overwrite it with a text that no longer holds it: the inner one stays.
    else if (change.to <= last.to) kept[kept.length - 1] = change
  }
  return kept
}

/** Whether an `Image` node stands anywhere inside `node`, at any depth (in emphasis, strike-through, a highlight). */
function holdsImage(node: SyntaxNode): boolean {
  let found = false
  node.toTree().iterate({ enter: (ref) => (found ||= ref.name === "Image", !found) })
  return found
}

/** The source with the changes applied (changes relative to `source`, not overlapping). */
export function applyChanges(source: string, changes: readonly SourceChange[]): string {
  let out = ""
  let at = 0
  for (const change of [...changes].sort((a, b) => a.from - b.from)) {
    out += source.slice(at, change.from) + change.insert
    at = change.to
  }
  return out + source.slice(at)
}

// ---- Files ----------------------------------------------------------------------------------------------------------------------

/** The kind of a file: by its type, else by the extension of its name. `null` for anything else. */
export function fileKind(file: Pick<File, "name" | "type">): MediaKind | null {
  if (file.type.startsWith("image/")) return "image"
  if (file.type.startsWith("video/")) return "video"
  if (file.type === "application/pdf") return "pdf"
  return mediaKind(file.name)
}

/** Whether a file matches an `accept` list (`.ext`, `type/*`, `type/sub`), the way a file input reads it. */
export function accepts(accept: string, file: Pick<File, "name" | "type">): boolean {
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .some((part) => (part.startsWith(".") ? name.endsWith(part) : part.endsWith("/*") ? type.startsWith(part.slice(0, -1)) : type === part))
}

/** Why a file is refused before the upload, or `null`: not one of the three kinds or not in `accept` (`type`), larger than `maxSize` (`size`). */
export function refusal(file: File, accept = DEFAULT_ACCEPT, maxSize?: number, kind?: MediaKind): "type" | "size" | null {
  const found = fileKind(file)
  if (!found || !accepts(accept, file) || (kind && found !== kind)) return "type"
  if (maxSize !== undefined && file.size > maxSize) return "size"
  return null
}

/** A file name as the part the author edits and the extension that stays: `pump.png` is `pump` and `.png`. */
export function splitName(name: string): { base: string; extension: string } {
  const dot = name.lastIndexOf(".")
  return dot > 0 ? { base: name.slice(0, dot), extension: name.slice(dot) } : { base: name, extension: "" }
}
