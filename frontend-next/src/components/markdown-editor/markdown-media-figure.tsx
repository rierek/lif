import { useRef, useState, type ReactNode } from "react"

import { markdownClasses, type MarkdownMedia } from "@/components/markdown/markdown"
import { MediaFigure, MediaPreview, type MediaLabels } from "@/components/media/media"

import { Confirm } from "./markdown-media-dialog"
import type { MarkdownMedium } from "./markdown-media"
import type { MarkdownMediaLabels } from "./markdown-media-labels"

/** What a medium in the text may do with the media of the field. The editor gives it through a facet; it is `null` without `media`. */
export type MediaActions = {
  labels: MarkdownMediaLabels
  /** The medium of the field with this URL, if there is one. */
  find: (url: string) => MarkdownMedium | undefined
  /** How many references in the text point at the URL now. */
  count: (url: string) => number
  edit?: (id: string) => void
  replace?: (id: string) => void
  remove?: (medium: MarkdownMedium) => Promise<void>
}

const ACTION = "inline-flex h-7 cursor-pointer items-center rounded px-2 text-xs text-text hover:bg-inset disabled:cursor-default disabled:opacity-60 outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"

type Props = {
  media: MarkdownMedia
  medium?: MarkdownMedium
  block: boolean
  actions: MediaActions
  labels?: Partial<MediaLabels>
  /** The host's drawing of the medium (`renderMedia`), in place of the figure; the actions stand below it. */
  replaced?: ReactNode
}

/**
 * A medium of the field in the editor: a click opens the preview, hover and keyboard focus show edit, replace and delete. On touch the first
 * tap shows the group and the second opens the preview. Delete asks at the medium, inline.
 */
export function EditorMediaFigure({ media, medium, block, actions, labels, replaced }: Props) {
  // Null until the first opening; the dialog stays mounted after it closes, so it can animate out and give the focus back.
  const [preview, setPreview] = useState<boolean | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const box = useRef<HTMLElement>(null)
  // The pointer of the press that leads to the click, and whether a first tap already showed the group.
  const pointer = useRef("")
  const shown = useRef(false)
  const text = actions.labels
  const hasGroup = !!medium && !!(actions.edit || actions.replace || actions.remove)

  const open = () => {
    const touch = pointer.current === "touch"
    pointer.current = ""
    if (touch && hasGroup && !shown.current) {
      shown.current = true
      // The focus inside the figure shows the group, as keyboard focus does.
      box.current?.querySelector<HTMLElement>("button[aria-haspopup]")?.focus()
      return
    }
    setPreview(true)
  }

  const group = hasGroup ? (
    <>
      {actions.edit && (
        <button type="button" className={ACTION} disabled={busy} onClick={() => actions.edit!(medium.id)}>
          {text.edit}
        </button>
      )}
      {actions.replace && (
        <button type="button" className={ACTION} disabled={busy} onClick={() => actions.replace!(medium.id)}>
          {text.replace}
        </button>
      )}
      {actions.remove && (
        <button type="button" className={ACTION} disabled={busy} onClick={() => (setFailed(false), setConfirming(true))}>
          {text.delete}
        </button>
      )}
    </>
  ) : undefined

  const Box = block ? "div" : "span"
  return (
    <Box
      ref={(node: HTMLElement | null) => {
        box.current = node
      }}
      aria-busy={busy || undefined}
      className={block ? "flex flex-col gap-2" : "inline-flex flex-col gap-1 align-bottom"}
      onPointerDownCapture={(event) => {
        pointer.current = event.pointerType
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) shown.current = false
      }}
    >
      {replaced === undefined ? (
        <MediaFigure
          src={media.src}
          kind={media.kind}
          alt={media.alt}
          caption={media.caption}
          title={medium?.title ?? media.title}
          inline={!block}
          labels={labels}
          onOpen={open}
          actions={group}
          className={block ? markdownClasses.image : undefined}
        />
      ) : (
        <>
          {replaced}
          {group && (
            <Box role="group" aria-label={labels?.actions ?? "Actions"} className="flex w-fit gap-0.5 rounded-md border border-border-strong bg-canvas p-0.5">
              {group}
            </Box>
          )}
        </>
      )}
      {confirming && medium && (
        <Confirm
          question={text.removeQuestion(medium.title, actions.count(medium.url))}
          labels={text}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false)
            setBusy(true)
            // On success the reference leaves the text and this widget with it; on failure the text stays and the medium says so.
            actions.remove!(medium).catch(() => {
              setBusy(false)
              setFailed(true)
            })
          }}
        />
      )}
      {failed && (
        <span role="alert" className="text-sm text-status-danger">
          {text.rowError}
        </span>
      )}
      {preview !== null && (
        <MediaPreview
          open={preview}
          onOpenChange={(next) => {
            if (!next) setPreview(false)
          }}
          src={media.src}
          kind={media.kind}
          title={medium?.title ?? media.title}
          alt={media.alt || undefined}
          size={medium?.size}
          labels={labels}
        />
      )}
    </Box>
  )
}
