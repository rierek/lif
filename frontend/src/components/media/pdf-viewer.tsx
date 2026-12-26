import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist"
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"

import { cn } from "@/lib/utils"

import { withDefaults, type MediaLabels, type PdfErrorCause } from "./media-labels"
import { isAllowedSrc } from "./media-kind"
import { DownloadLink, FOCUS, IconButton, MediaMessage, useNearViewport } from "./media-parts"
import { drawScale, MAX_PAGES, openCover, openPdf, pdfErrorCause } from "./pdf-document"

const MIN_ZOOM = 0.25
const MAX_ZOOM = 4
const ZOOM_STEP = 1.25
// Space around the pages in the scrolling area, in pixels.
const GAP = 16
// The first page shown in the text fits this box, in pixels.
const COVER_WIDTH = 288
const COVER_HEIGHT = 384
// A cover starts to load when it is this far from the visible area, so it is ready as it scrolls in.
const COVER_MARGIN = "200px"

const clampZoom = (scale: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale))

type DocumentState = { status: "loading" } | { status: "error"; cause: PdfErrorCause } | { status: "ready"; doc: PDFDocumentProxy; first: PDFPageProxy }

/** Opens the PDF at `src` and closes it again when `src` changes or the component goes away. */
function usePdfDocument(src: string): DocumentState {
  const [state, setState] = useState<DocumentState>({ status: "loading" })
  useEffect(() => {
    let stopped = false
    let task: PDFDocumentLoadingTask | undefined
    setState((previous) => (previous.status === "loading" ? previous : { status: "loading" }))
    openPdf(src, (opened) => {
      task = opened
      // The cleanup ran while the library loaded: nobody waits for this document any more.
      if (stopped) void opened.destroy()
    })
      .then(({ doc, first }) => {
        if (!stopped) setState({ status: "ready", doc, first })
      })
      .catch((error: unknown) => {
        if (!stopped) setState({ status: "error", cause: pdfErrorCause(error) })
      })
    return () => {
      stopped = true
      void task?.destroy()
    }
  }, [src])
  return state
}

type CoverState = { status: "loading" } | { status: "error" } | { status: "ready"; first: PDFPageProxy }

/**
 * Page 1 of the PDF at `src` for a cover, loaded while `near` is true. A load that is not done when the cover goes far from the screen is given up, and
 * starts again when it comes near; a page that is there stays. `done` is for the cover that has drawn the page: it lets go of the document, which is
 * destroyed when no other cover of the address needs it (see `openCover`).
 */
function usePdfCover(src: string, near: boolean): { state: CoverState; done: () => void } {
  const [state, setState] = useState<CoverState>({ status: "loading" })
  const held = useRef<{ release: () => void } | undefined>(undefined)
  const settled = useRef(false)
  useEffect(() => {
    settled.current = false
    setState((previous) => (previous.status === "loading" ? previous : { status: "loading" }))
    return () => {
      held.current?.release()
      held.current = undefined
    }
  }, [src])
  useEffect(() => {
    if (!near || settled.current || held.current) return
    const cover = openCover(src)
    held.current = cover
    let stopped = false
    cover.ready.then(
      (first) => {
        if (stopped) return
        settled.current = true
        setState({ status: "ready", first })
      },
      () => {
        if (stopped) return
        settled.current = true
        held.current = undefined
        cover.release()
        setState({ status: "error" })
      },
    )
    return () => {
      stopped = true
      if (!settled.current) {
        cover.release()
        held.current = undefined
      }
    }
  }, [src, near])
  const done = () => {
    held.current?.release()
    held.current = undefined
  }
  return { state, done }
}

/**
 * Draws `page` into the canvas at `scale` while `active`; when not active the canvas gives its memory back. A new draw waits for the previous one to end, as pdf.js needs.
 * The canvas keeps the size the page is shown at; a page that would need more pixels than a canvas may have is drawn at a lower resolution.
 * Returns whether the page is drawn.
 */
function usePageRender(canvas: RefObject<HTMLCanvasElement | null>, page: PDFPageProxy | undefined, scale: number, active: boolean): boolean {
  const previous = useRef<Promise<unknown>>(Promise.resolve())
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    if (!active || !page || !(scale > 0)) {
      element.width = 0
      element.height = 0
      setDrawn(false)
      return
    }
    let cancelled = false
    let task: RenderTask | undefined
    const ratio = window.devicePixelRatio || 1
    const viewport = page.getViewport({ scale: drawScale(page.getViewport({ scale: 1 }), scale, ratio) })
    const wait = previous.current
    setDrawn(false)
    void (async () => {
      await wait
      if (cancelled) return
      element.width = Math.max(1, Math.floor(viewport.width * ratio))
      element.height = Math.max(1, Math.floor(viewport.height * ratio))
      task = page.render({ canvas: element, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] })
      previous.current = task.promise.catch(() => undefined)
      await task.promise
      if (!cancelled) setDrawn(true)
    })().catch(() => undefined)
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [canvas, page, scale, active])
  return drawn
}

function Spinner() {
  return <span aria-hidden="true" className="size-6 animate-spin rounded-full border-2 border-border-strong border-t-text motion-reduce:animate-none" />
}

function Waiting({ labels }: { labels: MediaLabels }) {
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center gap-2 bg-inset p-6 text-center text-text-muted">
      <Spinner />
      <span>{labels.loading}</span>
      <span className="text-xs">{labels.loadingHint}</span>
    </div>
  )
}

type PdfPageProps = {
  doc: PDFDocumentProxy
  number: number
  total: number
  zoom: "fit" | number
  available: number
  base: { width: number; height: number }
  scroller: RefObject<HTMLDivElement | null>
  labels: MediaLabels
}

/** One page: a placeholder of the right size that draws itself only while it is near the visible area. */
function PdfPage({ doc, number, total, zoom, available, base, scroller, labels }: PdfPageProps) {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(false)
  const [page, setPage] = useState<PDFPageProxy>()

  useEffect(() => {
    const element = host.current
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root: scroller.current, rootMargin: "100% 0px" })
    observer.observe(element)
    return () => observer.disconnect()
  }, [scroller])

  useEffect(() => {
    if (!near || page) return
    let stopped = false
    doc.getPage(number).then(
      (loaded) => !stopped && setPage(loaded),
      () => undefined,
    )
    return () => {
      stopped = true
    }
  }, [doc, number, near, page])

  const natural = page ? page.getViewport({ scale: 1 }) : base
  const scale = zoom === "fit" ? clampZoom(available / natural.width) : zoom
  const width = Math.floor(natural.width * scale)
  const height = Math.floor(natural.height * scale)
  const drawn = usePageRender(canvas, page, scale, near)
  const waiting = near && !drawn

  return (
    <div
      ref={host}
      data-page={number}
      aria-busy={waiting}
      className="relative mx-auto shrink-0 bg-inset outline outline-border-strong"
      style={{ width, height, marginBottom: GAP }}
    >
      <canvas ref={canvas} role="img" aria-label={labels.pageName(number, total)} className="block" style={{ width, height }} />
      {waiting && (
        <span data-page-loading aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-text-muted">
          <Spinner />
          {labels.loading}
        </span>
      )}
    </div>
  )
}

type PdfReaderProps = {
  doc: PDFDocumentProxy
  first: PDFPageProxy
  src: string
  name?: string
  hideDownload?: boolean
  labels: MediaLabels
  className?: string
}

function PdfReader({ doc, first, src, name, hideDownload, labels, className }: PdfReaderProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState<"fit" | number>("fit")
  const [available, setAvailable] = useState(0)
  const base = first.getViewport({ scale: 1 })
  const total = Math.min(doc.numPages, MAX_PAGES)

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const measure = () => setAvailable(Math.max(0, element.clientWidth - 2 * GAP))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const scale = zoom === "fit" ? clampZoom(available / base.width) : zoom

  const scrollToPage = (number: number) => {
    const element = scroller.current
    const target = element?.querySelector<HTMLElement>(`[data-page="${number}"]`)
    if (element && target) element.scrollTo({ top: target.offsetTop - GAP })
    setPage(number)
  }

  // A zoom changes every height: keep the page the reader is on at the top.
  const zoomed = useRef(zoom)
  useLayoutEffect(() => {
    if (zoomed.current === zoom) return
    zoomed.current = zoom
    const element = scroller.current
    const target = element?.querySelector<HTMLElement>(`[data-page="${page}"]`)
    if (element && target) element.scrollTo({ top: target.offsetTop - GAP })
  }, [zoom, page])

  const frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const onScroll = () => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const element = scroller.current
      if (!element) return
      let current = 1
      for (const target of element.querySelectorAll<HTMLElement>("[data-page]")) {
        if (target.offsetTop - element.scrollTop > element.clientHeight / 3) break
        current = Number(target.dataset.page)
      }
      if (element.scrollTop + element.clientHeight >= element.scrollHeight - 1) current = total
      setPage(current)
    })
  }

  const zoomTo = (factor: number) => setZoom(clampZoom(scale * factor))

  return (
    <div className={cn("flex h-[60dvh] min-h-0 flex-col overflow-hidden rounded-md border border-border-strong", className)}>
      <div role="group" aria-label={labels.pdfToolbar} className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-shell px-2 py-1 text-sm text-text">
        <IconButton icon="up" label={labels.previousPage} disabled={page <= 1} onClick={() => scrollToPage(page - 1)} />
        <span className="min-w-14 text-center">{labels.pageOf(page, total)}</span>
        <IconButton icon="down" label={labels.nextPage} disabled={page >= total} onClick={() => scrollToPage(page + 1)} />
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-border-strong" />
        <IconButton icon="minus" label={labels.zoomOut} disabled={scale <= MIN_ZOOM} onClick={() => zoomTo(1 / ZOOM_STEP)} />
        <span className="min-w-12 text-center">{labels.zoom(Math.round(scale * 100))}</span>
        <IconButton icon="plus" label={labels.zoomIn} disabled={scale >= MAX_ZOOM} onClick={() => zoomTo(ZOOM_STEP)} />
        <IconButton icon="width" label={labels.fitWidth} onClick={() => setZoom("fit")} />
        {!hideDownload && <DownloadLink href={src} name={name} className="ml-auto">{labels.download}</DownloadLink>}
      </div>
      <div
        ref={scroller}
        role="region"
        aria-label={labels.pdfPages}
        // The pages scroll, so the area needs a keyboard stop of its own (axe: scrollable-region-focusable).
        tabIndex={0}
        onScroll={onScroll}
        className={cn("relative min-h-0 flex-1 overflow-auto bg-inset", FOCUS, "focus-visible:-outline-offset-2")}
        style={{ paddingTop: GAP, paddingInline: GAP }}
      >
        {available > 0 && Array.from({ length: total }, (_, index) => <PdfPage key={index} doc={doc} number={index + 1} total={total} zoom={zoom} available={available} base={base} scroller={scroller} labels={labels} />)}
      </div>
      {doc.numPages > total && (
        <p className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-shell px-3 py-2 text-xs text-text">
          {labels.pdfTruncated(total, doc.numPages)}
          {!hideDownload && <DownloadLink href={src} name={name}>{labels.download}</DownloadLink>}
        </p>
      )}
    </div>
  )
}

type PdfViewerProps = {
  /** The address of the PDF. It must have passed `isAllowedSrc`. */
  src: string
  /** The file name offered by the download. */
  name?: string
  /** Hide the download link when the surface around the viewer already has one. */
  hideDownload?: boolean
  labels?: Partial<MediaLabels>
  className?: string
}

/**
 * The pages of a PDF on canvases, with page display, previous and next, zoom and fit width.
 * `pdfjs-dist` and its worker load when the first PDF opens. Only the pages near the visible area are drawn.
 */
function PdfViewer({ src, name, hideDownload, labels: custom, className }: PdfViewerProps) {
  const labels = withDefaults(custom)
  const document = usePdfDocument(src)
  if (document.status === "ready") return <PdfReader key={src} doc={document.doc} first={document.first} src={src} name={name} hideDownload={hideDownload} labels={labels} className={className} />
  return (
    <div className={cn("flex h-[60dvh] min-h-0 flex-col overflow-hidden rounded-md border border-border-strong", className)}>
      {document.status === "loading" ? (
        <Waiting labels={labels} />
      ) : (
        <div className="flex flex-1 items-center justify-center bg-inset p-4">
          <MediaMessage icon="file" title={labels.pdfError[document.cause]} hint={labels.pdfErrorHint[document.cause]}>
            {!hideDownload && isAllowedSrc(src) && <DownloadLink href={src} name={name}>{labels.download}</DownloadLink>}
          </MediaMessage>
        </div>
      )}
    </div>
  )
}

type PdfCoverProps = {
  src: string
  /** The accessible name of the image: the alt text of the medium. */
  label?: string
  labels?: Partial<MediaLabels>
  className?: string
}

/**
 * The first page of a PDF as an image, for a PDF in the text. The PDF loads while the cover is near the visible area, in a queue (a few at a time),
 * and covers of the same address share one load. As soon as the page is drawn the cover lets go of the document: the canvas holds the pixels and no
 * document stays open or keeps loading. A load that is not done when the reader scrolls away is given up.
 */
function PdfCover({ src, label, labels: custom, className }: PdfCoverProps) {
  const labels = withDefaults(custom)
  const frame = useRef<HTMLSpanElement>(null)
  const near = useNearViewport(frame, COVER_MARGIN, false)
  const { state: cover, done } = usePdfCover(src, near)
  const canvas = useRef<HTMLCanvasElement>(null)
  const first = cover.status === "ready" ? cover.first : undefined
  const natural = first?.getViewport({ scale: 1 })
  const scale = natural ? Math.min(COVER_WIDTH / natural.width, COVER_HEIGHT / natural.height) : 0
  const drawn = usePageRender(canvas, first, scale, true)
  // `done` only reads refs, so the page being drawn is all this waits for.
  useEffect(() => {
    if (drawn) done()
  }, [drawn])

  const box = "flex max-w-full items-center justify-center rounded border border-border-strong bg-inset p-4 text-center text-xs text-text-muted"
  const placeholder = { width: COVER_WIDTH, height: COVER_WIDTH * 0.55 }
  return (
    <span ref={frame} className="block max-w-full">
      {cover.status === "error" ? (
        <span role="status" className={cn(box, className)} style={placeholder}>{labels.figureError}</span>
      ) : !natural ? (
        <span role="status" className={cn(box, className)} style={placeholder}>{labels.loading}</span>
      ) : (
        <canvas
          ref={canvas}
          role={label ? "img" : undefined}
          aria-label={label}
          aria-hidden={label ? undefined : true}
          className={cn("block max-w-full rounded border border-border-strong", className)}
          style={{ width: Math.max(1, Math.floor(natural.width * scale)), height: Math.max(1, Math.floor(natural.height * scale)) }}
        />
      )}
    </span>
  )
}

export { PdfCover, PdfViewer }
export type { PdfCoverProps, PdfViewerProps }

