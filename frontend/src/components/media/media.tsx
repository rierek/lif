import { useMemo, useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"
import { Dialog, type DialogProps } from "@/components/dialog/dialog"

import { isAllowedSrc, mediaKind, type MediaKind } from "./media-kind"
import { labelTexts, withDefaults, withLabelDefaults, type MediaLabels, type PdfErrorCause } from "./media-labels"
import { DownloadLink, FOCUS, MediaMessage, useNearViewport } from "./media-parts"
import { setPdfWorkerSrc } from "./pdf-document"
import { PdfCover, PdfViewer, type PdfViewerProps } from "./pdf-viewer"

const FRAME = "rounded border border-border-strong"

type MediaFigureProps = {
  /** The address of the medium. Anything `isAllowedSrc` refuses is shown as text and never loaded. */
  src: string
  /** The alt text: the `alt` of an image, the accessible name of a video or of the first page of a PDF. */
  alt?: string
  /** The visible caption. With a caption the medium sits in a `<figure>` with a `<figcaption>`. */
  caption?: string
  /** The file name. It names the button that opens the preview. */
  title?: string
  /** The kind of the medium. By default the extension of `src` decides. */
  kind?: MediaKind
  /** A click, Enter or Space on the medium calls this, usually to open a `MediaPreview`. Without it the medium is not a button. */
  onOpen?: () => void
  /** Buttons for the medium, for example edit and delete. They show on hover and on keyboard focus. */
  actions?: ReactNode
  /**
   * The medium stands in a sentence. A `<figure>` and a `<div>` cannot stand in a paragraph, so the figure is made of `<span>` and the caption
   * becomes the tooltip of the medium: a caption needs a block of its own. Default false.
   */
  inline?: boolean
  labels?: Partial<MediaLabels>
  className?: string
}

// A video asks for its metadata when it comes within this distance of the visible area, and not before.
const VIDEO_MARGIN = "200px"

function FigureVideo({ src, name, onFail }: { src: string; name?: string; onFail: () => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  const near = useNearViewport(ref, VIDEO_MARGIN)
  return <video ref={ref} src={src} controls preload={near ? "metadata" : "none"} aria-label={name} onError={onFail} className={cn("block max-h-80 max-w-full", FRAME)} />
}

function FigureMedia({ src, alt, title, kind, labels: custom, onFail }: Pick<MediaFigureProps, "src" | "alt" | "title" | "labels"> & { kind: MediaKind; onFail: () => void }) {
  const name = alt || title
  if (kind === "image") return <img src={src} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer" onError={onFail} className={cn("block max-h-80 max-w-full", FRAME)} />
  if (kind === "video") return <FigureVideo src={src} name={name} onFail={onFail} />
  return <PdfCover src={src} label={name} labels={custom} />
}

function FigureBody({ kind, caption, onOpen, actions, inline, className, ...media }: Omit<MediaFigureProps, "kind"> & { kind: MediaKind }) {
  const labels = withDefaults(media.labels)
  const [failed, setFailed] = useState(false)
  // In a sentence there is no `<figure>` and no `<div>`: the elements are spans and the caption is the tooltip.
  const Wrapper = inline ? "span" : caption ? "figure" : "div"
  const Box = inline ? "span" : "div"
  return (
    <Wrapper title={inline ? caption || undefined : undefined} className={cn("group/figure max-w-full", inline ? "inline-block align-bottom" : "m-0 flex w-fit flex-col gap-1", className)}>
      <Box className={inline ? "relative inline-block max-w-full align-bottom" : "relative"}>
        {failed ? (
          <span role="status" className={cn("flex min-h-24 min-w-48 items-center justify-center bg-inset p-4 text-center text-xs text-text-muted", FRAME)}>
            {labels.figureError}
          </span>
        ) : (
          <FigureMedia {...media} kind={kind} onFail={() => setFailed(true)} />
        )}
        {onOpen && (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={media.title || media.alt || media.src}
            onClick={onOpen}
            // The controls of a video sit in its bottom strip: leave them free.
            className={cn("absolute inset-x-0 top-0 rounded", kind === "video" && !failed ? "bottom-12" : "bottom-0", FOCUS)}
          />
        )}
        {actions && (
          <Box
            role="group"
            aria-label={labels.actions}
            className="absolute right-1.5 top-1.5 z-10 flex items-center gap-0.5 rounded-md border border-border-strong bg-canvas p-0.5 text-text opacity-0 pointer-events-none transition-opacity group-focus-within/figure:pointer-events-auto group-focus-within/figure:opacity-100 group-hover/figure:pointer-events-auto group-hover/figure:opacity-100 motion-reduce:transition-none"
          >
            {actions}
          </Box>
        )}
      </Box>
      {caption && !inline && <figcaption className="text-center text-xs text-text-muted">{caption}</figcaption>}
    </Wrapper>
  )
}

/**
 * A medium in the text: an image, a video with controls, or the first page of a PDF, with an optional caption.
 * It opens the preview through `onOpen` and shows `actions` on hover and focus. A source that is not allowed shows as text.
 */
function MediaFigure({ kind, ...figure }: MediaFigureProps) {
  const resolved = kind ?? mediaKind(figure.src)
  if (!resolved || !isAllowedSrc(figure.src)) return <span className="break-all text-text-muted">{figure.src}</span>
  return <FigureBody key={figure.src} kind={resolved} {...figure} />
}

type MediaPaneProps = {
  /** The address of the medium. Anything `isAllowedSrc` refuses shows a message and no link. */
  src: string
  /** The file name: shown, and offered by the download. */
  title: string
  /** The kind of the medium. By default the extension of `src` decides. */
  kind?: MediaKind
  /** The size in bytes. */
  size?: number
  /** The alt text of the image, the accessible name of the video. By default the title. */
  alt?: string
  /** Show the title line. A dialog that carries the title in its header turns it off. */
  showTitle?: boolean
  labels?: Partial<MediaLabels>
  className?: string
}

function PaneMedia({ src, title, kind, alt, labels: custom }: Pick<MediaPaneProps, "src" | "title" | "alt" | "labels"> & { kind: MediaKind }) {
  const labels = withDefaults(custom)
  const [failed, setFailed] = useState(false)
  if (kind === "pdf") return <PdfViewer src={src} name={title} hideDownload labels={custom} />
  if (failed) {
    return kind === "image" ? (
      <MediaMessage icon="image" title={labels.imageError} hint={labels.imageErrorHint} />
    ) : (
      <MediaMessage icon="play" title={labels.videoError} hint={labels.videoErrorHint} />
    )
  }
  const fail = () => setFailed(true)
  if (kind === "image") return <img src={src} alt={alt ?? title} referrerPolicy="no-referrer" onError={fail} className="mx-auto block max-h-[60dvh] max-w-full object-contain" />
  return <video src={src} controls preload="metadata" aria-label={alt ?? title} onError={fail} className="mx-auto block max-h-[60dvh] max-w-full" />
}

/**
 * One medium shown large: title, kind, size and a download link above an image fitted to the pane, a video with controls or a PDF in the `PdfViewer`.
 * The download link stays in every state, an error included.
 */
function MediaPane({ src, title, kind, size, alt, showTitle = true, labels: custom, className }: MediaPaneProps) {
  const labels = withDefaults(custom)
  const resolved = kind ?? mediaKind(src)
  const allowed = isAllowedSrc(src)
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          {showTitle && <p className="truncate font-semibold text-text">{title}</p>}
          <p className="flex gap-2 text-xs text-text-muted">
            {resolved && <span>{labels.kind[resolved]}</span>}
            {resolved && size !== undefined && <span aria-hidden="true">·</span>}
            {size !== undefined && <span>{labels.size(size)}</span>}
          </p>
        </div>
        {allowed && <DownloadLink href={src} name={title}>{labels.download}</DownloadLink>}
      </div>
      {resolved && allowed ? (
        <PaneMedia key={src} src={src} title={title} kind={resolved} alt={alt} labels={custom} />
      ) : (
        <MediaMessage icon="file" title={labels.unsupported} hint={labels.unsupportedHint} />
      )}
    </div>
  )
}

type MediaPreviewProps = Omit<MediaPaneProps, "showTitle" | "className"> &
  Pick<DialogProps, "trigger" | "open" | "defaultOpen" | "onOpenChange" | "initialFocus" | "finalFocus"> & {
    /** The width of the dialog. `size` is the size of the file. */
    dialogSize?: DialogProps["size"]
  }

/** A `Dialog` with a `MediaPane`: the large view of one medium. Escape closes it and the focus returns to the opener. */
function MediaPreview({ trigger, open, defaultOpen, onOpenChange, dialogSize = "lg", initialFocus, finalFocus, ...pane }: MediaPreviewProps) {
  const { close } = withDefaults(pane.labels)
  const dialogLabels = useMemo(() => ({ close }), [close])
  return (
    <Dialog trigger={trigger} open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange} size={dialogSize} initialFocus={initialFocus} finalFocus={finalFocus} title={pane.title} labels={dialogLabels}>
      <MediaPane {...pane} showTitle={false} />
    </Dialog>
  )
}

export { DownloadLink, isAllowedSrc, labelTexts, mediaKind, MediaFigure, MediaPane, MediaPreview, PdfViewer, setPdfWorkerSrc, withLabelDefaults }
export type { MediaFigureProps, MediaKind, MediaLabels, MediaPaneProps, MediaPreviewProps, PdfErrorCause, PdfViewerProps }

