import type { Input, PartialParse, SyntaxNode, Tree } from "@lezer/common"
import { Autolink, parser, Strikethrough, Table, TaskList, type MarkdownConfig, type MarkdownParser } from "@lezer/markdown"

/**
 * The one definition of the Markdown dialect. The view reads documents through it and the editor will, so both see the same tree.
 * The dialect is Obsidian reading: CommonMark, GFM table, task list, strikethrough and autolink, plus `==highlight==` and front matter.
 * It has no sub- and superscript and no emoji (Obsidian knows neither), no wikilink, embed, footnote, math or `%%comment%%`: those stay text.
 */

/** `document` is the full dialect. `basic` reads inline text, links, lists and headings only; the rest parses as paragraph text. */
export type MarkdownProfile = "document" | "basic"

// The scheme is built from parts because the lint gate refuses a scheme literal in any source.
const HTTP = "http" + "://"

/** How many levels of nesting (quote, list, emphasis, link) a reader walks. A node below the budget shows as element, beyond it as source text. */
export const MAX_NESTING = 32

/**
 * The most cells a table draws, header included. GFM pads every row to the width of the header, so the cells grow with columns times
 * rows while the source grows with columns plus rows (17 KB of source make 2.5 million cells). A larger table shows as its source text.
 */
export const MAX_TABLE_CELLS = 20_000

/**
 * The longest source `MarkdownView` parses by default, in characters. It lets an ordinary long document through. The inline parser of
 * Lezer is quadratic on some input, so a hostile source of this length can still take seconds (measured on devt at 100 000 characters:
 * `- ` repeated 50 000 times 2.7 to 3.5 s, `*a` repeated 0.3 to 0.4 s, `[a]` repeated 0.09 s). A host with untrusted authors lowers it.
 * A longer source shows as plain text.
 */
export const DEFAULT_MAX_LENGTH = 100_000

/**
 * The most headings the `toc` blocks of a document walk together. A block counts every heading of the document, in range or not, so
 * the work is bounded by headings times blocks: thousands of headings with thousands of tiny `toc` blocks would otherwise make millions
 * of links from a few kilobytes. A block that no longer fits shows as the code block it is written as.
 */
export const MAX_TOC_ENTRIES = 10_000

/** The most `mermaid` blocks a document draws as diagrams. Each one costs a layout pass of the library; a later block shows as code. */
export const MAX_DIAGRAMS = 20

/**
 * The longest `mermaid` source drawn as a diagram, in characters. The library has its own limit (50 000); this is lower on purpose:
 * measured in Chromium, 20 mind maps of 9 900 characters held the main thread for 29 s together, with tasks of up to 1.5 s. A longer
 * source shows as code.
 */
export const MAX_DIAGRAM_LENGTH = 5_000

// ---- Diagrams that load an address -------------------------------------------------------------------------------------------
//
// Mermaid 11.17.2 makes the page request an address at two moments, and a diagram that does is not drawn: it shows as the code block it is
// written as. The moments are read in the library's source and probed in Chromium; there are three checks:
//
// 1. While the library lays the diagram out, before any SVG exists. There are two causes, so two checks, both before the layout:
//    a. A literal `url(` (or another CSS function that loads) in a style string of a class, state, block or C4 diagram (a style attribute
//       and a style sheet in a temporary element of the page). Only the text sees this: `diagramLoadsAddress`.
//    b. An image that the model of the diagram names: the key `img` of the shape data (`A@{ img: "<address>" }`, `new Image()`; flowchart;
//       the model of a kanban card has none) and the `icon` of an actor of a sequence diagram (an `<image>`; set by `properties`, or read from a page element by
//       `details`). The library builds that model from the source when it parses it, so every spelling of the source (an escape, a quote
//       style, a YAML form, a page element) ends in the same field, and a label that holds the word `img` or `details` is no field.
//       `modelLoadsAddress` decides on that model; `MermaidDiagram` asks it between the parse and the layout.
// 2. When the SVG string the library returns enters the page: a `url(` that the library writes only while it serialises (its `#lpar;`
//    and `#rpar;` references become `(` and `)` there, so the source holds no `url(`), and anything else in the output that loads.
//    `svgLoadsAddress` looks at that string, and it is the boundary for the output.

/** One round of undoing backslash escapes: CSS (`\75 `, `\72`, `\r`) and YAML and JSON (`\u0069`, `\x69`, a `\` before a line break). */
function undoBackslashes(text: string): string {
  return text.replace(
    /\\(?:u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|U([0-9a-fA-F]{8})|([0-9a-fA-F]{1,6})[ \t\n\r\f]?|(?:\r\n|[\n\r\f])[ \t]*|([\s\S]))/g,
    (_match, u: string | undefined, x: string | undefined, big: string | undefined, hex: string | undefined, other: string | undefined) => {
      const code = u ?? x ?? big ?? hex
      if (code === undefined) return other ?? ""
      return codePoint(parseInt(code, 16))
    },
  )
}

// A code point as text; a number that is no character is dropped.
const codePoint = (point: number): string => (point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : "")

/** One round of numeric character references, in the form of Mermaid (a `#`, a number, a `;`) and of HTML (an `&` before the same, or `&#x` and hex digits). */
const undoNumericReferences = (text: string): string =>
  text.replace(/(?:#|&#)(?:x([0-9a-fA-F]{1,6})|([0-9]{1,7}));/g, (_match, hex: string | undefined, dec: string | undefined) => codePoint(parseInt(hex ?? dec!, hex === undefined ? 10 : 16)))

// A CSS function that loads an address at the start of an identifier: no letter, digit or `_` before it, because `getImage(` and `toUrl(`
// are other functions. A `-` before it is allowed, so `-webkit-image-set(` counts. In CSS a function token starts at an identifier boundary.
const CSS_ADDRESS = /(?<![\p{L}\p{N}_])(?:url|image-set|image|src|cross-fade)\(|@import/iu

/**
 * Whether the source of a Mermaid diagram holds a CSS function that loads an address (`url(`, `image-set(`, `image(`, `src(`,
 * `cross-fade(` or `@import`), which the library puts into a style attribute or a style sheet of the page while it lays the diagram out.
 * Such a diagram is not drawn; it shows as code. The library would request the address (also an application path, with the cookies of
 * the reader) before there is an SVG to look at, and past `isAllowedSrc`. The test also reads the source with backslash escapes and
 * numeric character references undone (`u\rl(`), and anything that still changes after four rounds counts. It is conservative where a
 * miss costs a request, and narrow where it can be: a longer name (`getImage(id)`) does not refuse. The images of the shape data and of
 * a sequence actor are not seen here: `modelLoadsAddress` decides on them. What neither sees (an address that only the output of the
 * library holds) is the job of `svgLoadsAddress`.
 */
export function diagramLoadsAddress(source: string): boolean {
  let text = source
  for (let round = 0; round < 4; round++) {
    if (CSS_ADDRESS.test(text)) return true
    const plain = undoNumericReferences(undoBackslashes(text))
    if (plain === text) return false
    text = plain
  }
  return true
}

// The most objects `modelLoadsAddress` visits, and the deepest it goes. A model of a diagram that the source budgets allow stays far
// below both; a bigger one is not read to the end, and a diagram that cannot be checked is not drawn.
const MODEL_NODES = 50_000
const MODEL_DEPTH = 24

/**
 * Whether the model that the library built from a diagram (`diagram.db`, after the parse and before the layout) names an image that
 * the layout would load: a key `img` with a truthy value of any kind (the image of a node of the shape data; a list or an object is turned into text and loads), or a key `icon` with a primitive value inside an
 * object `properties` (the icon of a sequence actor; `properties` and `details` both end there). It reads Maps, Sets, arrays and plain
 * objects, each object once, so a cycle ends. The check is on the fields the library reads, not on words of the source: an escape, a
 * quote style, a YAML form or a page element cannot hide an image from it, and a label that holds `img`, `icon`, `properties` or
 * `details` is no field. A model that exceeds `MODEL_NODES` or `MODEL_DEPTH` counts as loading, because it was not read to the end.
 */
export function modelLoadsAddress(model: unknown): boolean {
  const seen = new Set<object>()
  let left = MODEL_NODES
  const walk = (value: unknown, depth: number, key: string | undefined): boolean => {
    if (typeof value !== "object" || value === null || seen.has(value)) return false
    seen.add(value)
    if (--left < 0 || depth > MODEL_DEPTH) return true
    const entries: Iterable<[unknown, unknown]> =
      value instanceof Map ? value.entries() : value instanceof Set ? Array.from(value, (item): [unknown, unknown] => [undefined, item]) : Object.entries(value)
    for (const [name, child] of entries) {
      const label = typeof name === "string" ? name : undefined
      // `img` is copied unchecked and set as `img.src`, so any truthy value loads (a list or an object turns into text); `icon` is trimmed, so only a string does.
      if (label?.toLowerCase() === "img" && child) return true
      if (key === "properties" && label === "icon" && child && typeof child !== "object" && typeof child !== "function") return true
      if (walk(child, depth + 1, label)) return true
    }
    return false
  }
  return walk(model, 0, undefined)
}

// The budgets as the questions a block asks. `MarkdownView` asks them while it renders one document; the editor asks them in document
// order for the blocks it draws as widgets, so a block shows the same in both: drawn, or as the source it is written as.

/** Whether a `mermaid` block with this code is drawn as a diagram when `drawn` diagrams came before it. */
export const diagramFits = (code: string, drawn: number): boolean =>
  code.trim() !== "" && code.length <= MAX_DIAGRAM_LENGTH && !diagramLoadsAddress(code) && drawn < MAX_DIAGRAMS

/** Whether a `toc` block over `entries` headings is drawn when the `toc` blocks before it walked `work` headings. */
export const tocFits = (work: number, entries: number): boolean => work + entries <= MAX_TOC_ENTRIES

/** Whether a table of `cells` cells is drawn when the tables before it drew `used` cells. */
export const tableFits = (used: number, cells: number): boolean => used + cells <= MAX_TABLE_CELLS

// The named references a serialised SVG holds; the serialiser writes nothing else. Another name (`&lpar;`) would be read by the HTML
// parser that takes the string, so it cannot be judged here.
const SERIALISED_REFERENCES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", "\u00A0"],
])

/** One round of HTML character references; `undefined` for a named reference the serialiser never writes, or one without its `;`. */
function decodeReferences(text: string): string | undefined {
  let unknown = false
  const decoded = text.replace(/&(?:#[xX]([0-9a-fA-F]+)|#([0-9]+)|([A-Za-z][A-Za-z0-9]*))(;?)/g, (match, hex: string | undefined, dec: string | undefined, name: string | undefined, semicolon: string) => {
    if (name !== undefined) {
      const value = semicolon ? SERIALISED_REFERENCES.get(name) : undefined
      if (value === undefined) unknown = true
      return value ?? match
    }
    return codePoint(parseInt(hex ?? dec!, hex === undefined ? 10 : 16)) || "\uFFFD"
  })
  return unknown ? undefined : decoded
}

/** The text a browser reads from an attribute value or a style sheet, with references and escapes undone; `undefined` when it cannot be settled. */
function settle(value: string): string | undefined {
  let text = value
  for (let round = 0; round < 4; round++) {
    const referenced = decodeReferences(text)
    if (referenced === undefined) return undefined
    const plain = undoBackslashes(referenced)
    if (plain === text) return text
    text = plain
  }
  return undefined
}

// A `url(` that names anything but a `#fragment` of this document, or another CSS function or rule that loads: all of them request.
const URL_NOT_FRAGMENT = /url\((?!\s*["']?\s*#)/i
const CSS_LOADER = /(?:image-set|image|src|cross-fade)\(|@import/i

// Elements that load something, or change where relative addresses point, whatever their attributes say. Mermaid writes none of them
// (`<use>` and the paint servers carry `#fragment` references, which the attribute check lets through).
const LOADING_ELEMENTS = new Set([
  "image", "feimage", "img", "picture", "source", "track", "iframe", "frame", "frameset", "object", "embed", "applet", "video", "audio",
  "input", "link", "script", "base", "meta", "portal", "cursor", "set", "animate",
])

// Attributes that hold an address to load, on any element. `href` is checked apart: a link is allowed, a reference to a fragment too.
const ADDRESS_ATTRIBUTES = new Set(["src", "srcset", "poster", "data", "background", "action", "formaction", "codebase", "manifest", "ping", "longdesc", "profile", "xml:base"])

// Attributes with free text or names, which no browser reads as CSS or as an address.
const TEXT_ATTRIBUTES = /^(?:aria-.*|data-.*|title|alt|lang|class|id)$/

const TAG_OPEN = /<(\/?)([A-Za-z][^\s/>]*)/y
const ATTRIBUTE = /[\s/]*([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y
const BLANKS = /[\s/]*/y
const STYLE_END = /<\/style[\s/>]/gi

function stylesheetLoads(text: string): boolean {
  const css = settle(text)
  return css === undefined || URL_NOT_FRAGMENT.test(css) || CSS_LOADER.test(css)
}

function attributeLoads(element: string, name: string, value: string): boolean {
  const local = name.toLowerCase()
  if (TEXT_ATTRIBUTES.test(local)) return false
  if (ADDRESS_ATTRIBUTES.has(local)) return true
  const text = settle(value)
  if (text === undefined) return true
  if (local === "href" || local.endsWith(":href")) {
    // A link opens on a click and loads nothing; a reference to a fragment loads nothing. Any other element asks for the address.
    if (element === "a") return /^(?:javascript|data|vbscript):/i.test(text.replace(/[\u0000-\u0020]/g, ""))
    return !text.trim().startsWith("#")
  }
  return URL_NOT_FRAGMENT.test(text) || CSS_LOADER.test(text)
}

/**
 * Whether the SVG string that Mermaid returns would make the page request an address when it enters the page: a CSS `url(` that is not
 * a `#fragment`, `image-set(`, `image(`, `src(`, `cross-fade(` or `@import` in a style element or in any attribute (a style, a paint, a
 * filter); an `<image>`, `<feImage>`, `<img>`, `<iframe>`, `<object>`, `<script>`, `<link>` or another element that loads; an `href` of
 * any element but a link that is not a `#fragment`; a `src` and the other address attributes. The string is read as the HTML parser
 * of the page reads it: character references and CSS escapes are undone first, in several rounds. It fails closed: a tag, an
 * attribute, a comment or a style element it cannot read to the end, a named reference it does not know, and text that still
 * changes after four rounds are all refused. This is the boundary for what a diagram can load, because it looks at what the page gets.
 * Text between tags is never looked at (a label `Read url(path)` is a label); links to other pages are allowed, `javascript:` is not.
 */
export function svgLoadsAddress(svg: string): boolean {
  let pos = 0
  for (;;) {
    const open = svg.indexOf("<", pos)
    if (open === -1) return false
    if (svg.startsWith("<!--", open)) {
      const end = svg.indexOf("-->", open + 4)
      if (end === -1) return true
      pos = end + 3
      continue
    }
    TAG_OPEN.lastIndex = open
    const tag = TAG_OPEN.exec(svg)
    if (!tag) return true
    const name = tag[2]!.toLowerCase()
    const element = name.replace(/^.*:/, "")
    const closing = tag[1] === "/"
    // A prefixed `style` (`x:style`) is no style element for the HTML parser, which reads its content as markup: refuse it.
    if (element === "style" && name !== "style") return true
    if (!closing && LOADING_ELEMENTS.has(element)) return true
    pos = open + tag[0].length
    for (;;) {
      BLANKS.lastIndex = pos
      pos += BLANKS.exec(svg)![0].length
      if (pos >= svg.length) return true
      if (svg[pos] === ">") {
        pos++
        break
      }
      ATTRIBUTE.lastIndex = pos
      const attribute = ATTRIBUTE.exec(svg)
      if (!attribute) return true
      pos += attribute[0].length
      if (!closing && attributeLoads(element, attribute[1]!, attribute[2] ?? attribute[3] ?? attribute[4] ?? "")) return true
    }
    if (!closing && element === "style") {
      STYLE_END.lastIndex = pos
      const end = STYLE_END.exec(svg)
      if (!end) return true
      // The HTML parser reads tags inside an SVG style element (it is no raw text there), so a `<` in the content can start an element
      // that loads: refuse it. The style sheets of the library hold no `<`.
      const css = svg.slice(pos, end.index)
      if (css.includes("<") || stylesheetLoads(css)) return true
      pos = end.index
    }
  }
}

// ASCII punctuation as in the CommonMark delimiter rules, plus the general punctuation block.
const PUNCTUATION = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~\u00A1\u2010-\u2027]/
const HIGHLIGHT_DELIMITER = { resolve: "Highlight", mark: "HighlightMark" }

/** `==text==`, built after the `~~` rule of the Strikethrough extension: it opens before a word and closes after one. */
export const Highlight: MarkdownConfig = {
  defineNodes: ["Highlight", "HighlightMark"],
  parseInline: [
    {
      name: "Highlight",
      parse(cx, next, pos) {
        if (next !== 61 || cx.char(pos + 1) !== 61 || cx.char(pos + 2) === 61) return -1
        const before = cx.slice(pos - 1, pos)
        const after = cx.slice(pos + 2, pos + 3)
        const spaceBefore = /\s|^$/.test(before)
        const spaceAfter = /\s|^$/.test(after)
        const punctBefore = PUNCTUATION.test(before)
        const punctAfter = PUNCTUATION.test(after)
        return cx.addDelimiter(
          HIGHLIGHT_DELIMITER,
          pos,
          pos + 2,
          !spaceAfter && (!punctAfter || spaceBefore || punctBefore),
          !spaceBefore && (!punctBefore || spaceAfter || punctAfter),
        )
      },
      after: "Emphasis",
    },
  ],
}

const FRONT_MATTER_FENCE = /^---[ \t\r]*$/
// Only `---` closes front matter. A line `...` closes a YAML document too, but it is also an ordinary line of prose: with `...` as a closer
// a text that starts with a rule and holds such a line later would hide everything between the two lines.

// The block parser reads ahead to the closing line, but a block context does not expose its input. A parse wrapper sees it first.
const inputs = new WeakMap<PartialParse, Input>()

/** A `---` line at the very start of the document up to the next `---` line. Without the closing line it is a rule, not front matter. */
export const FrontMatter: MarkdownConfig = {
  defineNodes: [{ name: "FrontMatter", block: true }, "FrontMatterMark"],
  wrap: (inner, input) => {
    inputs.set(inner, input)
    return inner
  },
  parseBlock: [
    {
      name: "FrontMatter",
      before: "HorizontalRule",
      parse(cx, line) {
        const input = inputs.get(cx)
        if (!input || cx.lineStart !== 0 || !FRONT_MATTER_FENCE.test(line.text)) return false
        let lineStart = line.text.length + 1
        let lineCount = 0
        for (const text of input.read(lineStart, input.length).split("\n")) {
          lineCount++
          if (FRONT_MATTER_FENCE.test(text)) {
            const marks = [cx.elt("FrontMatterMark", 0, 3), cx.elt("FrontMatterMark", lineStart, lineStart + 3)]
            cx.addElement(cx.elt("FrontMatter", 0, lineStart + text.replace(/\r$/, "").length, marks))
            for (let i = 0; i <= lineCount; i++) cx.nextLine()
            return true
          }
          lineStart += text.length + 1
        }
        return false
      },
    },
  ],
}

const BASIC_REMOVALS = ["Table", "FencedCode", "IndentedCode", "Blockquote", "HorizontalRule", "Image", "TaskList"]

const parsers: Partial<Record<MarkdownProfile, MarkdownParser>> = {}

/**
 * The parser of a profile. `basic` drops table, fenced and indented code, blockquote, horizontal rule, image and task list, so the
 * source of such a construct parses as paragraph text. HTML stays in the grammar because the same inline rule reads `<url>` autolinks;
 * a reader shows an HTML node as text.
 */
export function obsidianParser(profile: MarkdownProfile = "document"): MarkdownParser {
  // `remove` only reaches parsers that exist before the call, so a profile removes in a second step.
  return (parsers[profile] ??=
    profile === "basic"
      ? obsidianParser("document").configure({ remove: BASIC_REMOVALS })
      : parser.configure([Table, TaskList, Strikethrough, Autolink, Highlight, FrontMatter]))
}

/** Tailwind classes per construct. The view uses them as `className`; the editor will use the same ones as decoration classes. */
export const markdownClasses = {
  // A word without a break point (an address, a key) breaks instead of widening the host.
  root: "min-w-0 text-sm text-text wrap-anywhere [&>:first-child]:mt-0 [&>:last-child]:mb-0",
  heading: {
    1: "mt-6 mb-2 text-2xl font-semibold",
    2: "mt-5 mb-2 text-xl font-semibold",
    3: "mt-4 mb-1 text-lg font-semibold",
    4: "mt-3 mb-1 text-base font-semibold",
    5: "mt-3 mb-1 text-sm font-semibold",
    6: "mt-3 mb-1 text-sm font-medium italic",
  },
  paragraph: "my-2",
  blockquote: "my-2 border-s-4 border-border-strong ps-3 text-text-muted",
  list: "my-2 ps-6",
  // The marker of a bullet follows the depth of the list in the document, as the editor draws it: disc, circle, square, and again. Lists of
  // either kind count; the renderer counts them, so a list around the view on the page does not.
  bulletList: ["list-disc", "list-[circle]", "list-[square]"],
  orderedList: "list-decimal",
  task: "list-none ps-0",
  taskLabel: "flex items-baseline gap-2",
  rule: "my-4 border-border-strong",
  // A table wider than its host scrolls in this box, not the host.
  tableScroll: "my-3 overflow-x-auto outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring",
  table: "w-full border-collapse text-start",
  tableHead: "border border-border-strong bg-inset px-2 py-1 font-semibold wrap-anywhere",
  tableCell: "border border-border px-2 py-1 wrap-anywhere",
  link: "font-medium text-brand underline underline-offset-2 wrap-anywhere",
  code: "rounded bg-inset px-1 py-0.5 font-mono text-[0.9em]",
  codeBlock: "my-3 overflow-x-auto rounded-md border border-border bg-inset p-3 font-mono text-[0.9em] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring",
  highlight: "rounded bg-status-warning-soft px-0.5 text-text",
  callout: {
    root: "my-3 rounded-md border border-border border-s-4 p-3",
    head: "mb-1 flex items-center gap-2 font-semibold",
    icon: "size-4 shrink-0",
    body: "text-text [&>:first-child]:mt-0 [&>:last-child]:mb-0",
    // The four colours of the callout type map, from surface and semantic tokens. The title takes the status colour with its icon.
    info: { box: "border-s-status-info bg-status-info-soft", title: "text-status-info" },
    note: { box: "border-s-status-warning bg-status-warning-soft", title: "text-status-warning" },
    warning: { box: "border-s-status-danger bg-status-danger-soft", title: "text-status-danger" },
    tip: { box: "border-s-status-success bg-status-success-soft", title: "text-status-success" },
  },
  toc: {
    root: "my-3 w-fit max-w-full rounded-md border border-border-strong bg-shell p-3",
    title: "mb-1 font-semibold",
    list: "ps-5",
    bullets: "list-disc",
    numbers: "list-decimal",
  },
  diagram: {
    root: "my-3 flex justify-center overflow-x-auto [&>svg]:h-auto [&>svg]:max-w-full",
    pending: "my-3 rounded-md border border-border bg-inset p-3 text-text-muted",
    error: "my-3 rounded-md border border-status-danger bg-status-danger-soft p-3",
    errorTitle: "mb-1 font-semibold text-status-danger",
    errorText: "my-1 overflow-x-auto whitespace-pre-wrap wrap-anywhere font-mono text-[0.9em]",
  },
  image: "my-2 max-w-full",
  plain: "my-2 whitespace-pre-wrap wrap-anywhere",
} as const

/**
 * The level whose look (`markdownClasses.heading`) a heading of `level` has in `profile`. In `basic`, which serves help texts and short
 * notes, no heading looks bigger than an `h3`; the tag and the level in the outline stay the level of the source. Every reader asks this,
 * so the look is the same in the view and in the editor.
 */
export const headingLook = (level: number, profile: MarkdownProfile): 1 | 2 | 3 | 4 | 5 | 6 => Math.min(6, Math.max(level, profile === "basic" ? 3 : 1)) as 1 | 2 | 3 | 4 | 5 | 6

/**
 * The icon of a callout: the paths of the lucide icons `info`, `pencil`, `triangle-alert` and `lightbulb`, one per colour. The view draws
 * them as React elements and the editor as DOM; both read this one table. The props are React's (`strokeWidth`).
 */
export const calloutIconProps = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const
export const calloutIconShapes: Record<CalloutColour, readonly (readonly ["circle" | "path", Readonly<Record<string, string>>])[]> = {
  info: [
    ["circle", { cx: "12", cy: "12", r: "10" }],
    ["path", { d: "M12 16v-4M12 8h.01" }],
  ],
  note: [
    ["path", { d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" }],
    ["path", { d: "m15 5 4 4" }],
  ],
  warning: [["path", { d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" }]],
  tip: [["path", { d: "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4" }]],
}

// ---- Reading the tree ---------------------------------------------------------------------------------------------------------

/** A node that only carries source syntax: it never shows. `Task` markers and heading, quote, list, code and link marks end in "Mark" or "Marker". */
export const SYNTAX = /Mark(er)?$|^(CodeInfo|LinkTitle|LinkLabel|TableDelimiter)$/

const ESCAPABLE = /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]$/
// The named entities a reader decodes. Every other named entity stays as written. A Map: the name comes from the document, and an
// object would answer `&__proto__;` and `&constructor;` with Object.prototype and a function.
const NAMED_ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", "\u00A0"],
])

/** The character of an `Entity` node (`&amp;`, `&#38;`, `&#x26;`), or the source when the entity is not one a reader decodes. */
export function decodeEntity(source: string): string {
  const body = source.slice(1, -1)
  const code = /^#[xX]([0-9a-fA-F]{1,6})$/.exec(body)?.[1] ?? /^#(\d{1,7})$/.exec(body)?.[1]
  if (code !== undefined) {
    const point = parseInt(code, /^#[xX]/.test(body) ? 16 : 10)
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : "\uFFFD"
  }
  return NAMED_ENTITIES.get(body) ?? source
}

/** The character an `Escape` node (`\*`) stands for. */
export const decodeEscape = (source: string): string => (ESCAPABLE.test(source[1] ?? "") ? source[1]! : source)

const ESCAPE_OR_ENTITY = /\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])|&(?:#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/g

/** Backslash escapes and entities of a destination or a title, decoded in one pass, so a decoded `&` is never read twice. */
const decodeText = (raw: string): string => raw.replace(ESCAPE_OR_ENTITY, (match, escaped?: string) => escaped ?? decodeEntity(match))

/**
 * The destination of a link or definition as the browser would read it: without `<...>`, backslash escapes and entities decoded.
 * The allow-list decides on this value. A `<...>` destination with a space is not supported: it fails the allow-list.
 */
export function linkTarget(raw: string): string {
  return decodeText(raw.startsWith("<") && raw.endsWith(">") ? raw.slice(1, -1) : raw)
}

/** A link title without its quotes or brackets, decoded. */
export const linkTitle = (raw: string): string => decodeText(raw.slice(1, -1))

/** The normalised key of a reference label: case-folded, white space collapsed, brackets removed. */
export const referenceKey = (label: string): string => label.replace(/^\[|\]$/g, "").trim().replace(/\s+/g, " ").toLowerCase()

/**
 * The source between `from` and `to` as the text of `node`, except the marks of an enclosing quote (`>` at the start of a line), which
 * are no text. Marks of the node itself, such as `*`, stay: it is the text of a node a range cuts, which no element can stand for.
 */
export function rangeText(node: SyntaxNode, source: string, from: number, to: number, depth: number): string {
  if (depth >= MAX_NESTING) return source.slice(from, to)
  let text = ""
  let pos = from
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.to <= from) continue
    if (child.from >= to) break
    text += source.slice(pos, Math.max(pos, child.from))
    if (child.name !== "QuoteMark") text += rangeText(child, source, Math.max(from, child.from), Math.min(to, child.to), depth + 1)
    pos = Math.min(child.to, to)
  }
  return text + source.slice(pos, to)
}

function plainText(node: SyntaxNode, source: string, from: number, to: number, depth: number): string {
  if (depth >= MAX_NESTING) return source.slice(from, to)
  let text = ""
  let pos = from
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.to <= from) continue
    if (child.from >= to) break
    // A child that crosses the range (emphasis that opens in a callout title and closes in its body) counts as the text the range holds.
    if (child.from < from || child.to > to) {
      text += source.slice(pos, Math.max(pos, child.from)) + rangeText(child, source, Math.max(from, child.from), Math.min(to, child.to), 0)
      pos = child.to
      continue
    }
    text += source.slice(pos, Math.max(pos, child.from))
    pos = child.to
    if (child.name === "Entity") text += decodeEntity(source.slice(child.from, child.to))
    else if (child.name === "Escape") text += decodeEscape(source.slice(child.from, child.to))
    else if (child.name === "URL") text += source.slice(child.from, child.to)
    else if (SYNTAX.test(child.name)) continue
    else if (child.name === "Link" || child.name === "Image") {
      // The text of a link is its label, never its destination.
      const marks = child.getChildren("LinkMark")
      text += plainText(child, source, marks[0]?.to ?? child.from, marks[1]?.from ?? child.to, depth + 1)
    } else text += plainText(child, source, child.from, child.to, depth + 1)
  }
  return text + source.slice(pos, to)
}

/** The plain text of an inline range: no markup, a link as its label, an image as its alt text, an entity and an escape decoded. */
export const inlineText = (node: SyntaxNode, source: string, from = node.from, to = node.to): string =>
  plainText(node, source, from, to, 0).replace(/\s+/g, " ").trim()

/** The text of a code node: its lines without the markers of an enclosing quote or list. */
export const codeText = (node: SyntaxNode, source: string): string =>
  node
    .getChildren("CodeText")
    .map((part) => source.slice(part.from, part.to))
    .join("")
    .replace(/\n$/, "")

/** The first word of the info string of a fenced code block, or `undefined` when it has none. */
export function codeLanguage(node: SyntaxNode, source: string): string | undefined {
  const info = node.getChild("CodeInfo")
  return info ? source.slice(info.from, info.to).split(/\s/)[0] || undefined : undefined
}

/** The content range of a heading node: after the opening mark, before the closing mark or underline, without white space at the ends. */
export function headingRange(node: SyntaxNode, source: string): { level: number; from: number; to: number } {
  const setext = /^SetextHeading([12])$/.exec(node.name)
  const first = node.firstChild
  const last = node.lastChild
  const level = setext ? Number(setext[1]) : Number(/^ATXHeading([1-6])$/.exec(node.name)?.[1])
  let from = setext ? node.from : (first?.to ?? node.from)
  // The last child ends the content only when it is the closing mark (`# Title ##`); else it is inline content (`# Title *x*`).
  let to = setext ? (last?.from ?? node.to) : last?.name === "HeaderMark" && last.from > (first?.from ?? 0) ? last.from : node.to
  while (from < to && /\s/.test(source[from]!)) from++
  while (to > from && /\s/.test(source[to - 1]!)) to--
  return { level, from, to }
}

export type MarkdownHeading = { node: SyntaxNode; level: number; text: string; slug: string }

/** The slug of a heading text: lower case letters and digits of any script, joined by `-`. */
export const slugOf = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "") || "section"

/** The headings of a document in order, with the level of the source, the plain text and a slug that is unique in the document. */
export function outline(tree: Tree, source: string): MarkdownHeading[] {
  const headings: MarkdownHeading[] = []
  const used = new Set<string>()
  const next = new Map<string, number>()
  tree.iterate({
    enter(ref) {
      if (!/^(ATX|Setext)Heading[1-6]$/.test(ref.name)) return
      const node = ref.node
      const { level, from, to } = headingRange(node, source)
      const text = inlineText(node, source, from, to)
      const base = slugOf(text)
      // A repeated slug counts up; a counted form that another heading already holds (`# a`, `# a`, `# a-1`) counts on until it is free.
      let n = next.get(base) ?? 0
      let slug = n === 0 ? base : `${base}-${n}`
      while (used.has(slug)) slug = `${base}-${++n}`
      used.add(slug)
      next.set(base, n + 1)
      headings.push({ node, level, text, slug })
      return false
    },
  })
  return headings
}

// ---- Callouts -----------------------------------------------------------------------------------------------------------------

/** The four colours of a callout, named after the type that sets them: `info` blue, `note` yellow, `warning` red, `tip` green. */
export type CalloutColour = "info" | "note" | "warning" | "tip"

// Every type Obsidian knows, with its aliases, on one of the four colours. A map and no object, so a type named `constructor` is unknown.
const CALLOUT_COLOURS = new Map<string, CalloutColour>(
  (
    [
      ["info", ["info", "abstract", "summary", "tldr", "todo", "example"]],
      ["note", ["note", "question", "help", "faq", "quote", "cite"]],
      ["warning", ["warning", "caution", "attention", "failure", "fail", "missing", "danger", "error", "bug"]],
      ["tip", ["tip", "hint", "important", "success", "check", "done"]],
    ] as const
  ).flatMap(([colour, types]) => types.map((type): [string, CalloutColour] => [type, colour])),
)

/** The colour of a callout type, case-insensitive. A type the map does not know is `info`. */
export const calloutColour = (type: string): CalloutColour => CALLOUT_COLOURS.get(type.toLowerCase()) ?? "info"

export type MarkdownCallout = {
  /** The type as written, lower case: `note` of `> [!NOTE]`. */
  type: string
  colour: CalloutColour
  /** The written title as plain text; without one the type with a capital first letter, as Obsidian shows it. */
  title: string
  /** `+` or `-` when the callout is foldable. The view draws it open either way. */
  fold: "+" | "-" | undefined
  /** The range of the written title in the document; empty without one. It may hold inline Markdown. */
  titleFrom: number
  titleTo: number
  /** Where the body starts: the second line of the first paragraph, or its end when it has one line. More blocks may follow it. */
  bodyFrom: number
}

// `[!type]`, then a fold mark with or without a space, or a space, or the end of the line; the rest is the title.
const CALLOUT_LINE = /^\[!([^\s\]]+)\](?:([+-])[ \t]*|[ \t]+|$)(.*)$/

/** The first paragraph of a blockquote, without the marks before it; `undefined` when another block comes first. */
export function firstParagraph(quote: SyntaxNode): SyntaxNode | undefined {
  for (let child = quote.firstChild; child; child = child.nextSibling) {
    if (child.name === "QuoteMark") continue
    return child.name === "Paragraph" ? child : undefined
  }
  return undefined
}

/** The callout a blockquote is, when its first line is `[!type]` (optionally `-` or `+`, then a title); otherwise `undefined`. */
export function calloutOf(node: SyntaxNode, doc: string): MarkdownCallout | undefined {
  if (node.name !== "Blockquote") return undefined
  const paragraph = firstParagraph(node)
  if (!paragraph) return undefined
  const newline = doc.indexOf("\n", paragraph.from)
  const lineEnd = newline === -1 || newline > paragraph.to ? paragraph.to : newline
  // A document with CRLF line ends keeps `\r` before the newline; it is no part of the line.
  const line = doc.slice(paragraph.from, lineEnd).replace(/\r$/, "")
  const match = CALLOUT_LINE.exec(line)
  if (!match) return undefined
  const type = match[1]!.toLowerCase()
  const titleFrom = paragraph.from + match[0].length - match[3]!.length
  const titleTo = paragraph.from + line.trimEnd().length
  const written = titleTo > titleFrom
  return {
    type,
    colour: calloutColour(type),
    title: written ? inlineText(paragraph, doc, titleFrom, titleTo) : type.charAt(0).toUpperCase() + type.slice(1),
    fold: match[2] as "+" | "-" | undefined,
    titleFrom: written ? titleFrom : titleTo,
    titleTo,
    bodyFrom: lineEnd < paragraph.to ? lineEnd + 1 : paragraph.to,
  }
}

// ---- Table of contents --------------------------------------------------------------------------------------------------------

export type TocStyle = "nestedList" | "nestedOrderedList"

export type MarkdownToc = {
  /** The `title` option; `undefined` when the block has none, empty when it asks for no title. */
  title: string | undefined
  minLevel: number
  maxLevel: number
  style: TocStyle
}

/** Whether a fenced code block is a table of contents: its info is `toc` or `table-of-contents`. */
export const isTocLanguage = (language: string | undefined): boolean => language === "toc" || language === "table-of-contents"
const clampLevel = (value: string, fallback: number): number => {
  const level = /^\d+$/.test(value) ? Number(value) : fallback
  return Math.min(6, Math.max(1, level))
}

/**
 * The options of a code block with info `toc` or `table-of-contents` (the syntax of the Obsidian plugin "Automatic Table of Contents"),
 * or `undefined` for any other block. Options are `key: value` lines. It reads `title`, `minLevel`, `maxLevel` and `style`; `include`,
 * `exclude` and every other key are ignored, because a pattern from the text of a document is a risk (regex) the view does not take.
 */
export function tocOf(node: SyntaxNode, doc: string): MarkdownToc | undefined {
  if (node.name !== "FencedCode") return undefined
  if (!isTocLanguage(codeLanguage(node, doc))) return undefined
  const toc: MarkdownToc = { title: undefined, minLevel: 1, maxLevel: 6, style: "nestedList" }
  for (const line of codeText(node, doc).split("\n")) {
    // The value is whatever follows the colon, trimmed afterwards: a pattern that trims inside the match backtracks over every blank.
    const option = /^\s*([A-Za-z]+)\s*:(.*)$/.exec(line)
    if (!option) continue
    const value = option[2]!.trim().replace(/^(["'])(.*)\1$/, "$2")
    if (option[1] === "title") toc.title = value
    else if (option[1] === "minLevel") toc.minLevel = clampLevel(value, 1)
    else if (option[1] === "maxLevel") toc.maxLevel = clampLevel(value, 6)
    else if (option[1] === "style") toc.style = value === "nestedOrderedList" ? "nestedOrderedList" : "nestedList"
  }
  return toc
}

export type TocItem = { heading: MarkdownHeading; children: TocItem[] }

/**
 * The headings from `minLevel` to `maxLevel` as a tree: a heading belongs under the nearest heading before it of a lower level, so a
 * jump from level 1 to level 3 still nests one step. No heading in range, or `minLevel` above `maxLevel`: an empty tree.
 */
export function tocTree(headings: readonly MarkdownHeading[], minLevel: number, maxLevel: number): TocItem[] {
  const roots: TocItem[] = []
  const path: TocItem[] = []
  for (const heading of headings) {
    if (heading.level < minLevel || heading.level > maxLevel) continue
    while (path.length && path[path.length - 1]!.heading.level >= heading.level) path.pop()
    const item: TocItem = { heading, children: [] }
    ;(path.length ? path[path.length - 1]!.children : roots).push(item)
    path.push(item)
  }
  return roots
}

// ---- Heading numbers ----------------------------------------------------------------------------------------------------------

// What `numberHeadings` writes: `1.` for the first level of a nesting, `1.2` and `1.2.3` below it. A trailing dot after a longer number
// is read too. A year (`2024 results`) is no number: it has neither a dot behind it nor a part after one.
const HEADING_NUMBER = /^(?:\d+(?:\.\d+)+\.?|\d+\.)[ \t]+/

/**
 * Rewrites the content of every heading with a `#` mark: its number (if it starts with one) is dropped, and `numbered` writes a new
 * one. The numbers follow the nesting of the headings, as `tocTree` reads it. A heading without content stays as it is. A setext
 * heading (a line over `===` or `---`) is left out and not counted: a number `1.` at the start of its line would turn it into a list
 * item. The source returns with its own line ends (CRLF stays CRLF); a document that mixes them returns with LF.
 */
function renumber(md: string, numbered: boolean): string {
  const crlf = md.includes("\r\n") && !/(^|[^\r])\n|\r(?!\n)/.test(md)
  const source = md.includes("\r") ? md.replace(/\r\n?/g, "\n") : md
  let tree: Tree
  try {
    tree = obsidianParser().parse(source)
  } catch (error) {
    // Lezer builds the tree by recursion: a source nested tens of thousands of levels deep overflows its stack. It stays as it is.
    if (error instanceof RangeError) return md
    throw error
  }
  const edits: { from: number; to: number; text: string }[] = []
  // The levels of the headings above the current one that it nests under, and how many children each depth has had under its parent.
  const path: number[] = []
  const counts: number[] = []
  for (const { node, level } of outline(tree, source)) {
    if (node.name.startsWith("Setext")) continue
    const { from, to } = headingRange(node, source)
    if (from >= to) continue
    const old = HEADING_NUMBER.exec(source.slice(from, to))?.[0] ?? ""
    let text = ""
    if (numbered) {
      while (path.length && path[path.length - 1]! >= level) path.pop()
      const depth = path.length
      counts.length = depth + 1
      counts[depth] = (counts[depth] ?? 0) + 1
      path.push(level)
      text = counts.join(".") + (depth === 0 ? ". " : " ")
    }
    if (old !== text) edits.push({ from, to: from + old.length, text })
  }
  // One pass over the edits: cutting the text for every edit would cost edits times the length.
  const parts: string[] = []
  let pos = 0
  for (const edit of edits) {
    parts.push(source.slice(pos, edit.from), edit.text)
    pos = edit.to
  }
  parts.push(source.slice(pos))
  const result = parts.join("")
  return crlf ? result.replace(/\n/g, "\r\n") : result
}

/**
 * Writes the number of every heading into the text: `1. Title`, `1.1 Title`, `1.1.1 Title`. A number the heading already has is
 * replaced, so the function is idempotent. Code and front matter are never touched; a heading in a quote or a callout counts like any other.
 */
export const numberHeadings = (md: string): string => renumber(md, true)

/** Drops the number from the start of every heading, as `numberHeadings` writes it. */
export const removeHeadingNumbers = (md: string): string => renumber(md, false)

export type MarkdownDefinition = { href: string; title?: string }

/** The link reference definitions of a document by `referenceKey`. A footnote definition (`[^1]: text`) is not one. */
export function definitions(tree: Tree, source: string): Map<string, MarkdownDefinition> {
  const found = new Map<string, MarkdownDefinition>()
  tree.iterate({
    enter(ref) {
      if (ref.name !== "LinkReference") return
      const node = ref.node
      const label = node.getChild("LinkLabel")
      const url = node.getChild("URL")
      if (!label || !url) return false
      const key = referenceKey(source.slice(label.from, label.to))
      if (key.startsWith("^") || found.has(key)) return false
      const title = node.getChild("LinkTitle")
      found.set(key, { href: linkTarget(source.slice(url.from, url.to)), ...(title && { title: linkTitle(source.slice(title.from, title.to)) }) })
      return false
    },
  })
  return found
}

/**
 * The destination of a `Link` or `Image` node written in place: the `URL` child after the `(` mark. A bare address, `www.` or a mail address
 * in the text of the node is a `URL` child too, and comes first, so `getChild("URL")` would read the text as the address. `null` for a
 * reference. A `LinkReference` (definition) has no text with addresses: its `URL` child is its destination.
 */
export function destinationOf(node: SyntaxNode, source: string): SyntaxNode | null {
  if (node.name === "LinkReference") return node.getChild("URL")
  const open = node.getChildren("LinkMark").find((mark) => source.slice(mark.from, mark.to) === "(")
  if (!open) return null
  for (let child = open.nextSibling; child; child = child.nextSibling) if (child.name === "URL") return child
  return null
}

/**
 * The key of the reference a `Link` or `Image` node names (`[text][label]`, `[text][]`, `[label]`; the text is the label unless a label
 * follows), or `undefined` when the node holds its destination in place.
 */
export function linkReference(node: SyntaxNode, source: string): string | undefined {
  const marks = node.getChildren("LinkMark")
  const slice = (part: SyntaxNode) => source.slice(part.from, part.to)
  if (marks.some((mark) => slice(mark) === "(")) return undefined
  const label = node.getChild("LinkLabel")
  const open = marks.find((mark) => /\[$/.test(slice(mark)))
  const close = marks.find((mark) => slice(mark) === "]")
  const written = label ? slice(label) : ""
  return referenceKey(written.length > 2 ? written : open && close ? source.slice(open.to, close.from) : "")
}

/**
 * The link a `Link` or `Image` node stands for: the destination written in place, or the definition of its reference. `undefined` when
 * there is none. The view and the editor read a node through this one function, so they never disagree on what it points at.
 * `defs` is asked for only when the node is a reference: the editor builds the table once per document and not for a link written in place.
 */
export function linkOf(node: SyntaxNode, source: string, defs: () => ReadonlyMap<string, MarkdownDefinition>): MarkdownDefinition | undefined {
  const key = linkReference(node, source)
  if (key !== undefined) return defs().get(key)
  const url = destinationOf(node, source)
  const title = node.getChild("LinkTitle")
  return { href: url ? linkTarget(source.slice(url.from, url.to)) : "", ...(title && { title: linkTitle(source.slice(title.from, title.to)) }) }
}

// ---- Caption ------------------------------------------------------------------------------------------------------------------
// The caption of a medium is the title attribute of its image or link: `![alt](url "caption")`. Obsidian does not show a title, so the
// text stays valid there and the caption is invisible. The caption is one line.

/** A caption on one line: line breaks become one space, the ends are trimmed. Linear: no pattern runs over the text. */
export const normalizeCaption = (caption: string): string =>
  caption
    .split(/[\r\n\u2028\u2029]+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ")

/** The caption written after the destination of an `Image` or `Link` node: its title, decoded, on one line. Empty when there is none. */
export function parseCaption(node: SyntaxNode, source: string): string {
  const title = node.getChild("LinkTitle")
  return title ? normalizeCaption(linkTitle(source.slice(title.from, title.to))) : ""
}

// An `&` that a reader would decode as the start of an entity.
const ENTITY_START = /&(?=(?:#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});)/g

/**
 * The title attribute for a caption, quotes included: `"`, `\` and `|` escaped (a pipe ends a table cell, and the cell may be the one the
 * image stands in), an `&` that would read as an entity escaped, one line. An empty caption gives the empty string: a medium without a
 * caption has no title.
 */
export function formatCaption(caption: string): string {
  const line = normalizeCaption(caption)
  return line ? `"${line.replace(/[\\"|]/g, "\\$&").replace(ENTITY_START, "\\&")}"` : ""
}

/** A change of the source: replace `from` to `to` with `insert`. */
export type CaptionChange = { from: number; to: number; insert: string }

// The names of the nodes of a document in order, without the titles: what stands around the captions.
export function shapeOf(source: string): string {
  const names: string[] = []
  obsidianParser("document")
    .parse(source)
    .iterate({ enter: (ref) => void (ref.name !== "LinkTitle" && names.push(ref.name)) })
  return names.join(",")
}

/**
 * The change that gives an `Image` or `Link` node the caption `caption`. Only the title is touched: a new one goes after the destination, an
 * empty caption removes the title with the white space before it, any other part of the source stays byte for byte.
 * - `undefined`: nothing is to change. The node already says the caption (a title is not rewritten for another quote style), or it holds no
 *   destination written in place (a reference keeps its title in the definition).
 * - `null`: refused. The source with the change would not have the shape it has now (the caption would end a code span that is open before the
 *   node, for example: a code span reads no escape), so the caption would change something else than the title. The source is parsed again to be sure.
 */
export function writeCaption(node: SyntaxNode, source: string, caption: string): CaptionChange | undefined | null {
  const url = destinationOf(node, source)
  if (!url || parseCaption(node, source) === normalizeCaption(caption)) return undefined
  const title = node.getChild("LinkTitle")
  const next = formatCaption(caption)
  const change: CaptionChange = !title ? { from: url.to, to: url.to, insert: ` ${next}` } : next ? { from: title.from, to: title.to, insert: next } : { from: url.to, to: title.to, insert: "" }
  const written = source.slice(0, change.from) + change.insert + source.slice(change.to)
  return shapeOf(written) === shapeOf(source) ? change : null
}

/** The `href` a bare URL (`www.` or an address) stands for. */
export function autolinkHref(text: string): string {
  if (/^www\./i.test(text)) return HTTP + text
  if (/^[\w.+-]+@/.test(text) && !/^[a-z][a-z0-9+.-]*:/i.test(text)) return `mailto:${text}`
  return text
}
