import type * as PdfjsModule from "pdfjs-dist"
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, PDFWorker } from "pdfjs-dist"

import { isAllowedSrc } from "./media-kind"
import type { PdfErrorCause } from "./media-labels"

type Pdfjs = typeof PdfjsModule

/** A document longer than this shows its first pages only: every page costs a node, a canvas and an observer, so a hostile file could freeze the tab. */
const MAX_PAGES = 2000
/** The most pixels of one canvas: the limit of the viewer of pdf.js. A page above it is drawn at a lower resolution and shown at its size. */
const MAX_CANVAS_PIXELS = 2 ** 25
/** The longest side of one canvas that every browser draws. */
const MAX_CANVAS_DIMENSION = 32767
/** The most PDFs a text opens at once for their first page. A note with many PDFs loads them in turns, so the network, the worker and the memory see a few at a time. */
const MAX_COVER_LOADS = 3

let running = 0
const waiting: Array<() => void> = []

/**
 * A place in the queue of cover loads. `ready` settles when it is the turn; `release` gives the place back, or leaves the queue while the
 * turn has not come, and may be called twice. The caller releases as soon as its document is open or has failed.
 */
function coverSlot(): { ready: Promise<void>; release: () => void } {
  let state: "waiting" | "running" | "done" = "waiting"
  let resolve = () => {}
  // The project targets a library without `Promise.withResolvers`.
  const ready = new Promise<void>((done) => (resolve = done))
  const start = () => {
    state = "running"
    running++
    resolve()
  }
  if (running < MAX_COVER_LOADS) start()
  else waiting.push(start)
  const release = () => {
    if (state === "running") {
      running--
      while (running < MAX_COVER_LOADS && waiting.length > 0) waiting.shift()!()
    } else if (state === "waiting") {
      const index = waiting.indexOf(start)
      if (index >= 0) waiting.splice(index, 1)
    }
    state = "done"
  }
  return { ready, release }
}

/** A failure on the way to the document, already sorted by cause. */
class PdfError extends Error {
  readonly reason: PdfErrorCause
  constructor(reason: PdfErrorCause, original: unknown) {
    super(original instanceof Error ? original.message : String(original))
    this.reason = reason
  }
}

/**
 * Sorts an error of pdf.js by its name, because the classes live in the library that loads on demand.
 * pdf.js wraps every failure of the transfer (closed port, reset connection, refusal by CORS) in `UnknownErrorException`, an HTTP error status
 * arrives as `ResponseException`. What is left is no error of the document or the transfer: a worker that did not start or a library that did not load.
 */
function pdfErrorCause(error: unknown): PdfErrorCause {
  if (error instanceof PdfError) return error.reason
  switch ((error as { name?: unknown } | null)?.name) {
    case "PasswordException":
      return "password"
    case "InvalidPDFException":
      return "damaged"
    case "ResponseException":
    case "UnknownErrorException":
      return "unreachable"
    default:
      return "viewer"
  }
}

let library: Promise<Pdfjs> | undefined

/** The library is a block of its own: it loads when the first PDF opens, and again after a failure. */
function loadLibrary(): Promise<Pdfjs> {
  library ??= import("pdfjs-dist").catch((error: unknown) => {
    library = undefined
    throw new PdfError("viewer", error)
  })
  return library
}

// The worker comes from the same package as the library, so the two always have the same version.
const bundledWorker = () => new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString()

let workerSrc: string | undefined
let worker: PDFWorker | undefined

/**
 * The address of the worker script of pdf.js for the whole page. By default the worker of the installed `pdfjs-dist`, found through the bundler.
 * Set it once, before a PDF opens, and only to a script of your own: if the worker does not start, pdf.js runs the script on the main thread of the page.
 * It is host configuration and never data of a document.
 */
function setPdfWorkerSrc(src: string | undefined) {
  if (src === workerSrc) return
  workerSrc = src
  worker?.destroy()
  worker = undefined
}

/**
 * One worker for every document of the page. It leaves only in two cases: its own start failed, or the address of the worker changed.
 * The abort of a loading task is no such case: a task that is destroyed while it loads (a reader who clicks through a list) must not cost a worker each time.
 */
function sharedWorker(lib: Pdfjs): PDFWorker {
  lib.GlobalWorkerOptions.workerSrc = workerSrc ?? bundledWorker()
  if (!worker) {
    const started = new lib.PDFWorker()
    worker = started
    started.promise.catch(() => {
      started.destroy()
      if (worker === started) worker = undefined
    })
  }
  return worker
}

type OpenPdf = { doc: PDFDocumentProxy; first: PDFPageProxy }

/**
 * Loads the library and opens the PDF. A source that `isAllowedSrc` refuses ends here: neither the library nor `getDocument` ever sees it.
 * `onTask` hands out the loading task at once, so the caller can destroy it while the document is still loading.
 * `cover` is for a document of which only page 1 is shown: pdf.js neither fetches the rest of the file on its own nor streams it, so a server that
 * answers range requests sends the ranges page 1 needs. A server that does not answer them sends the whole file; the cover then destroys the document
 * as soon as page 1 is drawn, which ends the transfer.
 */
async function openPdf(src: string, onTask: (task: PDFDocumentLoadingTask) => void, { cover = false } = {}): Promise<OpenPdf> {
  if (!isAllowedSrc(src)) throw new PdfError("refused", src)
  const lib = await loadLibrary()
  // `isEvalSupported` is an option of the older versions; this one has no code path that evaluates strings, and the flag stays off in case an older build is installed.
  // No `enableXfa`, no `enableScripting`: the form layer, the annotation layer and the scripting sandbox are never created.
  const params = { url: src, worker: sharedWorker(lib), isEvalSupported: false, ...(cover && { disableAutoFetch: true, disableStream: true }) }
  let task: PDFDocumentLoadingTask
  try {
    task = lib.getDocument(params)
  } catch (error) {
    // pdf.js reads the address at once and throws for one that no URL parser reads: that is a PDF that cannot be reached, not a failure of the viewer.
    throw new PdfError("unreachable", error)
  }
  onTask(task)
  const doc = await task.promise
  return { doc, first: await doc.getPage(1) }
}

/** How long a cover keeps its place in the queue while its load is silent, in milliseconds. The load goes on after it. */
const COVER_SLOT_MS = 10_000

type Cover = { refs: number; ready: Promise<PDFPageProxy>; stop: () => void }

// One load per address: every cover of the same PDF shares it.
const covers = new Map<string, Cover>()

function startCover(src: string): Cover {
  let stopped = false
  let task: PDFDocumentLoadingTask | undefined
  const slot = coverSlot()
  const ready = (async () => {
    await slot.ready
    if (stopped) throw new PdfError("unreachable", "the cover was let go")
    // A load that gives no sign of life must not hold the place of the others: it keeps it until its first bytes arrive or the patience is over.
    const patience = setTimeout(slot.release, COVER_SLOT_MS)
    try {
      const { first } = await openPdf(
        src,
        (opened) => {
          task = opened
          opened.onProgress = slot.release
          if (stopped) void opened.destroy()
        },
        { cover: true },
      )
      return first
    } finally {
      clearTimeout(patience)
      slot.release()
    }
  })()
  // The caller that let go does not wait for the result: a rejection after that is no error of anybody.
  ready.catch(() => {})
  return {
    refs: 0,
    ready,
    stop() {
      stopped = true
      slot.release()
      void task?.destroy()
    },
  }
}

/**
 * Page 1 of a PDF for a cover in the text. Covers of the same address share one load and one document; the document is destroyed when
 * the last cover lets go, so a cover that has drawn its page lets go and costs nothing more. The load waits for its turn in the queue
 * (`MAX_COVER_LOADS` at a time) and opens with `cover` set. `release` may be called twice; letting go while the load runs destroys it.
 */
function openCover(src: string): { ready: Promise<PDFPageProxy>; release: () => void } {
  let cover = covers.get(src)
  if (!cover) covers.set(src, (cover = startCover(src)))
  const shared = cover
  shared.refs++
  let released = false
  return {
    ready: shared.ready,
    release() {
      if (released) return
      released = true
      if (--shared.refs > 0) return
      if (covers.get(src) === shared) covers.delete(src)
      shared.stop()
    },
  }
}

/**
 * The scale to draw a page at, so that its canvas stays within `MAX_CANVAS_PIXELS` and `MAX_CANVAS_DIMENSION`.
 * `scale` is the scale the page is shown at; the canvas keeps that size on the screen, only its resolution changes: it drops above the limit and rises for a page thinner than a pixel.
 */
function drawScale(natural: { width: number; height: number }, scale: number, ratio: number): number {
  const width = natural.width * scale * ratio
  const height = natural.height * scale * ratio
  const factor = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)), MAX_CANVAS_DIMENSION / width, MAX_CANVAS_DIMENSION / height)
  const capped = scale * factor
  // A page thinner than a pixel at its size still gets a canvas of one pixel on each side, drawn at the scale that fills it, unless that breaks the dimension limit.
  const smallest = Math.max(1 / (natural.width * ratio), 1 / (natural.height * ratio))
  const filled = Math.max(capped, smallest)
  return natural.width * filled * ratio <= MAX_CANVAS_DIMENSION && natural.height * filled * ratio <= MAX_CANVAS_DIMENSION ? filled : capped
}

export { coverSlot, COVER_SLOT_MS, drawScale, MAX_CANVAS_DIMENSION, MAX_CANVAS_PIXELS, MAX_COVER_LOADS, MAX_PAGES, openCover, openPdf, PdfError, pdfErrorCause, setPdfWorkerSrc }

