import type { MediaKind } from "./media-kind"

/** Why a PDF cannot be shown. `viewer` means the PDF library or its worker did not load; `refused` means the address is not allowed. */
type PdfErrorCause = "password" | "damaged" | "unreachable" | "viewer" | "refused"

/** Every text of the item, so a project translates it in one place. Each component takes `Partial<MediaLabels>`. */
type MediaLabels = {
  /** The name of each kind, shown beside the size. */
  kind: Record<MediaKind, string>
  /** The size of a file, for example `1.4 MB`. */
  size: (bytes: number) => string
  download: string
  /** The accessible name of the close button of the preview dialog. */
  close: string
  /** The accessible name of the group of actions on a medium in the text. */
  actions: string
  loading: string
  loadingHint: string
  /** In the text: the medium did not load. */
  figureError: string
  imageError: string
  imageErrorHint: string
  videoError: string
  videoErrorHint: string
  /** The source is not allowed or its kind is unknown: nothing is loaded. */
  unsupported: string
  unsupportedHint: string
  pdfError: Record<PdfErrorCause, string>
  pdfErrorHint: Record<PdfErrorCause, string>
  pdfToolbar: string
  /** The accessible name of the scrolling area with the pages. */
  pdfPages: string
  previousPage: string
  nextPage: string
  zoomOut: string
  zoomIn: string
  fitWidth: string
  /** The notice under a document that has more pages than the viewer shows, for example `The first 2000 of 5000 pages are shown.` */
  pdfTruncated: (shown: number, total: number) => string
  /** The page display, for example `3 / 12`. */
  pageOf: (page: number, total: number) => string
  /** The accessible name of one page, for example `Page 3 of 12`. */
  pageName: (page: number, total: number) => string
  /** The zoom display, for example `100 %`. */
  zoom: (percent: number) => string
}

const UNITS = ["B", "KB", "MB", "GB"]

const DEFAULT_LABELS: MediaLabels = {
  kind: { image: "Image", video: "Video", pdf: "PDF" },
  size: (bytes) => {
    const power = Math.min(UNITS.length - 1, Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)))
    const value = bytes / 1024 ** power
    return `${power === 0 ? value : value.toFixed(1)} ${UNITS[power]}`
  },
  download: "Download",
  close: "Close",
  actions: "Actions",
  loading: "Loading…",
  loadingHint: "The PDF viewer is loading.",
  figureError: "Could not be loaded.",
  imageError: "The image cannot be shown",
  imageErrorHint: "The file is missing or is not a valid image. You can still download it.",
  videoError: "This browser cannot play the video",
  videoErrorHint: "Download the file and open it in a video player.",
  unsupported: "This file cannot be previewed",
  unsupportedHint: "The source is not allowed or the kind of file is unknown.",
  pdfError: {
    password: "The PDF is password protected",
    damaged: "The PDF cannot be shown",
    unreachable: "The PDF cannot be reached",
    viewer: "The PDF viewer cannot be loaded",
    refused: "The address of the PDF is not allowed",
  },
  pdfErrorHint: {
    password: "A PDF with a password is not shown here. You can still download it.",
    damaged: "The file is damaged or is not a PDF. You can still download it.",
    unreachable: "The server did not deliver the file. You can still download it.",
    viewer: "The viewer or its worker did not load. You can still download the PDF.",
    refused: "Only web addresses and paths of the app open here.",
  },
  pdfToolbar: "PDF controls",
  pdfPages: "PDF pages",
  previousPage: "Previous page",
  nextPage: "Next page",
  zoomOut: "Zoom out",
  zoomIn: "Zoom in",
  fitWidth: "Fit width",
  pdfTruncated: (shown, total) => `The first ${shown} of ${total} pages are shown. Download the PDF to read the rest.`,
  pageOf: (page, total) => `${page} / ${total}`,
  pageName: (page, total) => `Page ${page} of ${total}`,
  zoom: (percent) => `${percent} %`,
}

/** The default texts with the given ones on top. A text that is `undefined` leaves the default: it never erases one. */
function withLabelDefaults<T extends object>(defaults: T, custom?: Partial<T>): T {
  const labels = { ...defaults }
  for (const key of Object.keys(custom ?? {}) as (keyof T)[]) {
    const text = custom![key]
    if (text !== undefined) labels[key] = text as T[keyof T]
  }
  return labels
}

const withDefaults = (custom?: Partial<MediaLabels>): MediaLabels => withLabelDefaults(DEFAULT_LABELS, custom)

/**
 * The texts of `labels` as one string, to compare two label objects by what they say: a host usually builds a new object on every render. A text that is a function
 * counts by what it returns for two sample sizes (a size in bytes, a page count). Two objects with the same string say the same.
 */
function labelTexts(labels?: Partial<MediaLabels>): string {
  return JSON.stringify(labels ?? {}, (_key, value: unknown) => {
    if (typeof value !== "function") return value
    try {
      return [value(1536, 12), value(7, 3)]
    } catch {
      return "function"
    }
  })
}

export { labelTexts, withDefaults, withLabelDefaults }
export type { MediaLabels, PdfErrorCause }

