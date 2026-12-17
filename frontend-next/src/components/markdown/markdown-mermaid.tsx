import type Mermaid from "mermaid"
import { useEffect, useState } from "react"

import { diagramLoadsAddress, markdownClasses, modelLoadsAddress, svgLoadsAddress } from "./markdown-format"

type MermaidLabels = {
  /** Shown in place of a diagram while the library loads and draws it. */
  loading: string
  /** The heading above the message and the source of a diagram that failed. */
  error: string
}

type MermaidDiagramProps = { source: string; labels: MermaidLabels }

// The library is large, so it loads with the first diagram and never before: one promise, kept for every later diagram. A failed load
// (a chunk that did not arrive) is forgotten, so the next diagram tries again.
let library: Promise<typeof Mermaid> | undefined
const load = () =>
  (library ??= import("mermaid").then(
    (module) => module.default,
    (error: unknown) => {
      library = undefined
      throw error
    },
  ))

// Mermaid theme variable -> the token of the kit it takes its colour from. The diagram reads the tokens when it is drawn.
const COLOURS = {
  background: "--canvas",
  primaryColor: "--shell",
  primaryTextColor: "--text",
  primaryBorderColor: "--border-strong",
  secondaryColor: "--group",
  secondaryTextColor: "--text",
  secondaryBorderColor: "--border-strong",
  tertiaryColor: "--tile",
  tertiaryTextColor: "--text",
  tertiaryBorderColor: "--border-strong",
  textColor: "--text",
  lineColor: "--text-muted",
  mainBkg: "--shell",
  nodeBorder: "--border-strong",
  clusterBkg: "--group",
  clusterBorder: "--border-strong",
  edgeLabelBackground: "--canvas",
  noteBkgColor: "--status-warning-soft",
  noteTextColor: "--text",
  noteBorderColor: "--status-warning",
} as const

/** The theme variables of the page right now: its token colours, its font and its light or dark scheme. */
function themeVariables(): Record<string, string | boolean> {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const variables: Record<string, string | boolean> = { darkMode: root.classList.contains("dark") }
  for (const [variable, token] of Object.entries(COLOURS)) {
    const value = style.getPropertyValue(token).trim()
    // A token the page does not define keeps the colour of the library.
    if (value) variables[variable] = value
  }
  if (style.fontFamily) variables.fontFamily = style.fontFamily
  return variables
}

// The config keys a diagram source cannot set, at any depth (`%%{init: {"flowchart": {"htmlLabels": true}}}%%` included). The first six
// are the library's own default list and must stay in it, because `secure` replaces the default. The rest would let a source turn HTML
// labels on (HTML in a label loads images and links), add CSS (`url()` and `@import` request addresses of the source) or change fonts
// and theme variables (an address in them) or the DOMPurify settings of the labels.
const SECURE = [
  "secure",
  "securityLevel",
  "startOnLoad",
  "maxTextSize",
  "suppressErrorRendering",
  "maxEdges",
  "htmlLabels",
  "themeCSS",
  "fontFamily",
  "altFontFamily",
  "theme",
  "themeVariables",
  "dompurifyConfig",
]

let counter = 0
// Mermaid keeps one global configuration, so diagrams draw one after the other, each with the theme of the moment it starts.
let queue: Promise<unknown> = Promise.resolve()

type Rendered = { svg: string; id: string; theme: "light" | "dark" }

/**
 * The SVG of a diagram with the id it was drawn under and the theme it was drawn in, or `undefined` when the diagram would make the page
 * request an address. Two checks sit here. After the parse and before the layout, the model of the diagram is asked (`modelLoadsAddress`:
 * an image of a node, an icon of an actor), because the layout is what loads those. After the layout, the string the library returns is
 * asked (`svgLoadsAddress`), after the library has serialised and sanitised it, so nothing the source can write (a `#lpar;` reference, an
 * escape, a style string) reaches the page without passing it. The text rule on the source (`diagramLoadsAddress`) is the third: it stops
 * the CSS functions in style strings, which the library puts into the page while it lays the diagram out.
 */
async function render(source: string): Promise<Rendered | undefined> {
  const mermaid = await load()
  // The theme the colours are read in is the theme the SVG is kept under.
  const variables = themeVariables()
  mermaid.initialize({
    startOnLoad: false,
    // The SVG enters the page as markup. In `strict` the library encodes the labels and sanitises the SVG with DOMPurify, and drops
    // click handlers and script. A diagram may still carry config (`%%{init}%%`, front matter) that overrides what this call sets,
    // except the keys named in `secure`: see SECURE.
    securityLevel: "strict",
    // Labels are SVG text, not HTML. This is no guarantee for math: `$$x^2$$` in a label still makes a foreignObject with MathML (KaTeX).
    htmlLabels: false,
    theme: "base",
    themeVariables: variables,
    secure: SECURE,
    // A failure throws and the component shows it; the library draws no error graphic into the page.
    suppressErrorRendering: true,
  })
  const id = `fek-mermaid-${++counter}`
  try {
    // The parse builds the model of the diagram and loads nothing; the layout is what requests an image. The model says whether it will.
    // Most kinds keep their data in fields of `db`; the kinds that draw through the shared layout (flowchart, kanban, state, mindmap, ...)
    // also give it as `getData()`, and a `db` made of closures (kanban) shows only that.
    const { db } = await mermaid.mermaidAPI.getDiagramFromText(source)
    const data: unknown = "getData" in db && typeof db.getData === "function" ? db.getData() : undefined
    if (modelLoadsAddress([db, data])) return undefined
    const { svg } = await mermaid.render(id, source)
    return svgLoadsAddress(svg) ? undefined : { svg, id, theme: variables.darkMode ? "dark" : "light" }
  } finally {
    // The library measures in elements it adds to the body and removes them itself, except after some failures.
    document.getElementById(id)?.remove()
    document.getElementById(`d${id}`)?.remove()
  }
}

// The SVGs drawn so far, by theme (light or dark) and source, the newest `SVGS_KEPT`. A diagram that returns to a page (the editor shows
// the source of a block while the caret is in it, then draws it again) comes back at once, with no pending text and no layout pass.
// A `Map` keyed by source text, never an object. An SVG carries its id in the root, in its style rules and in the ids of its markers, so
// a hit is never handed out as it is kept: `own` gives every use an id of its own, and the string that results passes the address check.
const SVGS_KEPT = 32
const svgs = new Map<string, Rendered>()
const keyOf = (theme: string, source: string) => `${theme}:${source}`
const themeNow = () => (typeof document !== "undefined" && document.documentElement.classList.contains("dark") ? "dark" : "light")

/** The kept SVG of this source in the theme of the page, under an id no other diagram on the page has; `undefined` without one. */
function kept(source: string): string | undefined {
  const found = svgs.get(keyOf(themeNow(), source))
  if (!found) return undefined
  const svg = found.svg.replaceAll(found.id, `fek-mermaid-${++counter}`)
  return svgLoadsAddress(svg) ? undefined : svg
}

const draw = (source: string): Promise<string | undefined> => {
  const run = queue.then(() => render(source))
  queue = run.catch(() => undefined)
  return run.then((rendered) => {
    if (!rendered) return undefined
    const key = keyOf(rendered.theme, source)
    svgs.delete(key)
    svgs.set(key, rendered)
    if (svgs.size > SVGS_KEPT) svgs.delete(svgs.keys().next().value!)
    return rendered.svg
  })
}

type Drawn = { source: string; svg: string } | { source: string; error: string } | { source: string; refused: true }

/**
 * A Mermaid diagram. The library loads on the first diagram only. While it draws, the view shows `labels.loading`; a source Mermaid
 * cannot read shows the message of the library and the source under `labels.error`. A diagram is drawn once per source and per theme
 * (light or dark; the last 32 drawn are kept): any other change of theme shows on the next draw. A diagram that would load an address
 * shows as code, in three places: a source with a CSS function that loads (`diagramLoadsAddress`) is never given to the library, a model
 * with an image (`modelLoadsAddress`) never reaches the layout, and an SVG that would load (`svgLoadsAddress`) never enters the page. A
 * host that uses the component without `MarkdownView` is covered by all three.
 */
function MermaidDiagram({ source, labels }: MermaidDiagramProps) {
  const refused = diagramLoadsAddress(source)
  const [drawn, setDrawn] = useState<Drawn | undefined>(() => {
    const svg = refused ? undefined : kept(source)
    return svg === undefined ? undefined : { source, svg }
  })
  useEffect(() => {
    if (refused) return
    const hit = kept(source)
    if (hit !== undefined) {
      setDrawn((now) => (now?.source === source && "svg" in now ? now : { source, svg: hit }))
      return
    }
    let current = true
    draw(source).then(
      (svg) => current && setDrawn(svg === undefined ? { source, refused: true } : { source, svg }),
      (error: unknown) => current && setDrawn({ source, error: error instanceof Error ? error.message : String(error) }),
    )
    return () => {
      current = false
    }
  }, [source, refused])
  const classes = markdownClasses.diagram
  const asCode = (
    <pre tabIndex={0} className={markdownClasses.codeBlock}>
      <code className="language-mermaid">{source}</code>
    </pre>
  )
  if (refused) return asCode
  if (drawn?.source !== source) {
    return (
      <div role="status" className={classes.pending}>
        {labels.loading}
      </div>
    )
  }
  if ("refused" in drawn) return asCode
  if ("error" in drawn) {
    return (
      <div role="alert" className={classes.error}>
        <div className={classes.errorTitle}>{labels.error}</div>
        <pre className={classes.errorText}>{drawn.error}</pre>
        <pre tabIndex={0} className={markdownClasses.codeBlock}>
          <code>{source}</code>
        </pre>
      </div>
    )
  }
  return <div className={classes.root} dangerouslySetInnerHTML={{ __html: drawn.svg }} />
}

export { MermaidDiagram }
export type { MermaidDiagramProps, MermaidLabels }

