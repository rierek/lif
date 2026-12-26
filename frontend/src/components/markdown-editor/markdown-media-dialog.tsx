import type { EditorState } from "@codemirror/state"
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"
import { Dialog } from "@/components/dialog/dialog"
import type { MarkdownMediaRenderer } from "@/components/markdown/markdown"
import { DownloadLink, isAllowedSrc, MediaFigure, MediaPane, type MediaKind, type MediaLabels } from "@/components/media/media"

import { treeOf } from "./markdown-commands"
import {
  DEFAULT_ACCEPT,
  fileKind,
  mediaReferences,
  metaChanges,
  refusal,
  removeChanges,
  splitName,
  urlChanges,
  referenceCount,
  writableAddress,
  type MarkdownMediaAdapter,
  type MarkdownMediaMeta,
  type MarkdownMedium,
  type MediaReferences,
  type SourceChange,
} from "./markdown-media"
import { BUTTON, DANGER, DialogKeys, ERROR, FOCUS, PRIMARY, SMALL } from "./markdown-dialog-kit"
import type { MarkdownMediaLabels } from "./markdown-media-labels"

/**
 * The one dialog of the media of a field, with four views that take its place in turn: "list", "preview", "add" and "replace". It opens no
 * second dialog; editing and the confirmation of a removal happen inline in the row.
 */

export type MediaView =
  | { name: "list"; edit?: string }
  | { name: "preview"; url: string }
  | { name: "add"; files: readonly File[]; fromList: boolean }
  | { name: "replace"; id: string; fromList: boolean }

export type InsertMode = "inline" | "link"

/** What the dialog may do to the text of the editor. */
export type MediaText = {
  /** Writes the reference at the caret: an embed on a line of its own, a link in place. `address`: the address is refused; `place`: no block may stand at the caret. */
  insert: (url: string, meta: MarkdownMediaMeta, mode: InsertMode) => "inserted" | "address" | "place"
  /** Changes the references, read from the text as it is now, in one transaction outside the undo history. */
  rewrite: (build: (references: MediaReferences, source: string) => SourceChange[]) => void
}

/** Removes a medium from the field and, once the host agreed, its references from the text. Rejects (after `onError`) and changes nothing on failure. */
export async function removeMedium(media: MarkdownMediaAdapter, text: MediaText, medium: MarkdownMedium): Promise<void> {
  try {
    await media.remove!(medium.id)
  } catch (error) {
    media.onError?.(error, "remove")
    throw error
  }
  text.rewrite((references, source) => removeChanges(references, source, medium.url))
}

export const defaultMode = (kind: MediaKind): InsertMode => (kind === "pdf" ? "link" : "inline")

/** The number of rows drawn at first and per "show more": a list of thousands of media draws in steps. */
export const ROW_BUDGET = 100

/** How many removals "delete unused" runs at once; the rest wait their turn. */
export const REMOVE_CONCURRENCY = 4

const INPUT = `h-8 w-full min-w-0 rounded-md border border-border-strong bg-canvas px-2 text-sm text-text ${FOCUS}`

type DialogProps = {
  view: MediaView | null
  onView: (view: MediaView | null) => void
  media: MarkdownMediaAdapter
  labels: MarkdownMediaLabels
  mediaLabels?: Partial<MediaLabels>
  /** The host's drawing of media: the list loads no thumbnail of a medium it replaces. The preview, a click of the user, loads it. */
  renderMedia?: MarkdownMediaRenderer
  state: EditorState | null
  text: MediaText
  /** Puts the focus back where it belongs when the dialog closes (the editor or the opener) and returns false. */
  finalFocus: () => false
}

const titleOf = (view: MediaView, labels: MarkdownMediaLabels, preview?: string) =>
  view.name === "add" ? labels.addTitle : view.name === "replace" ? labels.replaceTitle : view.name === "preview" ? (preview ?? labels.preview) : labels.dialogTitle

export function MarkdownMediaDialog({ view, onView, media, labels, mediaLabels, renderMedia, state, text, finalFocus }: DialogProps) {
  const doc = state?.doc
  const references = useMemo(() => (state && view ? mediaReferences(treeOf(state), state.doc.toString()) : null), [doc, !!view])
  const byUrl = useMemo(() => new Map(media.items.map((item) => [item.url, item])), [media.items])
  const body = useRef<HTMLDivElement>(null)
  // Where the list was when a row opened the preview: "back" restores the scroll position and the focus of that row.
  const listPlace = useRef<{ scroll: number; focus: string } | null>(null)
  const dialogLabels = useMemo(() => ({ close: labels.close }), [labels.close])
  const current = view ?? { name: "list" }
  // A medium of the field, or a reference in the text that has no entry ("unknown"): both preview from their URL.
  const known = current.name === "preview" ? byUrl.get(current.url) : undefined
  const found = current.name === "preview" && !known ? references?.media.get(current.url) : undefined
  const previewed = known ?? (found && { url: found.src, kind: found.kind, title: found.title, alt: found.alt, size: undefined })
  const back =
    view && (view.name === "preview" || ((view.name === "add" || view.name === "replace") && view.fromList)) ? (
      <button type="button" className={cn(SMALL, "-ml-2 h-8")} onClick={() => onView({ name: "list" })}>
        <span aria-hidden="true">←</span>&nbsp;{labels.back}
      </button>
    ) : undefined

  return (
    <DialogKeys>
      <Dialog
        open={!!view}
        onOpenChange={(open) => {
          if (!open) onView(null)
        }}
        title={titleOf(current, labels, previewed?.title)}
        size={current.name === "preview" ? "lg" : "md"}
        labels={dialogLabels}
        headerStart={back}
        bodyRef={body}
        finalFocus={finalFocus}
      >
        {view?.name === "list" && references && (
          <ListView
            key="list"
            media={media}
            labels={labels}
            mediaLabels={mediaLabels}
            renderMedia={renderMedia}
            references={references}
            edit={view.edit}
            text={text}
            onView={onView}
            onPreview={(url, focus) => {
              listPlace.current = { scroll: body.current?.scrollTop ?? 0, focus }
              onView({ name: "preview", url })
            }}
            place={listPlace}
            body={body}
          />
        )}
        {view?.name === "preview" &&
          (previewed ? (
            <MediaPane src={previewed.url} kind={previewed.kind} title={previewed.title} alt={previewed.alt || undefined} size={previewed.size} labels={mediaLabels} showTitle={false} />
          ) : null)}
        {view?.name === "add" && <AddView key="add" files={view.files} fromList={view.fromList} media={media} labels={labels} text={text} onView={onView} />}
        {view?.name === "replace" && references && (
          <ReplaceView key={`replace-${view.id}`} medium={media.items.find((item) => item.id === view.id)} media={media} labels={labels} references={references} text={text} onView={onView} />
        )}
      </Dialog>
    </DialogKeys>
  )
}

// ---- Shared parts ---------------------------------------------------------------------------------------------------------------

function Progress({ fraction, label }: { fraction: number; label: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100)
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 w-full overflow-hidden rounded-full bg-inset">
      <div className="h-full bg-brand transition-[width] motion-reduce:transition-none" style={{ width: `${percent}%` }} />
    </div>
  )
}

function FileLine({ name, size, labels }: { name: string; size: number; labels: MarkdownMediaLabels }) {
  return (
    <p className="flex min-w-0 gap-2 rounded-md border border-border bg-inset px-3 py-2 text-sm">
      <span className="truncate font-medium" title={name}>
        {name}
      </span>
      <span className="shrink-0 text-text-muted">{labels.size(size)}</span>
    </p>
  )
}

/** A drop zone with a button that opens the file chooser. Files dropped or chosen go to `onFiles`. */
function DropZone({ accept, multiple, labels, onFiles, hint }: { accept: string; multiple: boolean; labels: MarkdownMediaLabels; onFiles: (files: File[]) => void; hint?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div
      data-over={over ? "" : undefined}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        const files = [...event.dataTransfer.files]
        if (files.length) onFiles(multiple ? files : files.slice(0, 1))
      }}
      className="flex flex-col items-center gap-3 rounded-md border border-dashed border-border-strong px-4 py-8 text-center text-sm text-text-muted data-over:border-brand data-over:bg-brand-soft"
    >
      <p>{labels.dropZone}</p>
      {hint}
      <button type="button" className={BUTTON} onClick={() => input.current?.click()}>
        {labels.chooseFile}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ""
          if (files.length) onFiles(files)
        }}
      />
    </div>
  )
}

function useAbort() {
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  return {
    start: () => {
      controller.current?.abort()
      controller.current = new AbortController()
      return controller.current.signal
    },
    abort: () => {
      controller.current?.abort()
      controller.current = null
    },
  }
}

/** The title without its extension, which stays and shows after the field. The label names the field alone. */
function TitleField({ value, onChange, extension, label }: { value: string; onChange: (value: string) => void; extension: string; label: string }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <span className="flex min-w-0 items-center gap-1">
        <input id={id} value={value} onChange={(event) => onChange(event.target.value)} className={INPUT} autoComplete="off" />
        {extension && <span className="shrink-0 text-text-muted">{extension}</span>}
      </span>
    </div>
  )
}

/** The cancel of a running call. It takes the focus when it appears: the button that started the call is disabled and would drop it. */
function CancelButton({ label, onCancel }: { label: string; onCancel: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => button.current?.focus(), [])
  return (
    <button ref={button} type="button" className={BUTTON} onClick={onCancel}>
      {label}
    </button>
  )
}

// ---- View "add" -----------------------------------------------------------------------------------------------------------------

type AddViewProps = { files: readonly File[]; fromList: boolean; media: MarkdownMediaAdapter; labels: MarkdownMediaLabels; text: MediaText; onView: (view: MediaView | null) => void }

function AddView({ files: initial, fromList, media, labels, text, onView }: AddViewProps) {
  const [queue, setQueue] = useState<{ files: File[]; skipped: string[] }>(() => checked(initial, media, labels))
  const [index, setIndex] = useState(0)
  const file = queue.files[index]
  return (
    <div className="flex flex-col gap-4">
      {queue.skipped.length > 0 && (
        <ul role="alert" className={cn(ERROR, "flex flex-col gap-1")}>
          {queue.skipped.map((message, at) => (
            <li key={at}>{message}</li>
          ))}
        </ul>
      )}
      {file ? (
        <AddForm
          key={index}
          file={file}
          counter={queue.files.length > 1 ? labels.fileCounter(index + 1, queue.files.length) : undefined}
          fromList={fromList}
          media={media}
          labels={labels}
          text={text}
          onDone={(inserted) => {
            if (index + 1 < queue.files.length) setIndex(index + 1)
            else onView(inserted ? null : { name: "list" })
          }}
        />
      ) : (
        <DropZone
          accept={media.accept ?? DEFAULT_ACCEPT}
          multiple
          labels={labels}
          onFiles={(files) => {
            setQueue(checked(files, media, labels))
            setIndex(0)
          }}
        />
      )}
    </div>
  )
}

function checked(files: readonly File[], media: MarkdownMediaAdapter, labels: MarkdownMediaLabels): { files: File[]; skipped: string[] } {
  const accepted: File[] = []
  const skipped: string[] = []
  for (const file of files) {
    const reason = refusal(file, media.accept, media.maxSize)
    if (reason === "type") skipped.push(labels.refusedType(file.name))
    else if (reason === "size") skipped.push(labels.refusedSize(file.name, labels.size(media.maxSize!)))
    else accepted.push(file)
  }
  return { files: accepted, skipped }
}

type AddFormProps = Omit<AddViewProps, "files" | "onView"> & { file: File; counter?: string; onDone: (inserted: boolean) => void }

function AddForm({ file, counter, fromList, media, labels, text, onDone }: AddFormProps) {
  const id = useId()
  const kind = fileKind(file) ?? "image"
  const { base, extension } = splitName(file.name)
  const [title, setTitle] = useState(base)
  const [alt, setAlt] = useState("")
  const [caption, setCaption] = useState("")
  const [mode, setMode] = useState<InsertMode>(defaultMode(kind))
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useAbort()
  const submitButton = useRef<HTMLButtonElement>(null)
  const busy = progress !== null
  // When a call ends (cancel, error) the cancel button goes: the submit button, enabled again, takes the focus back.
  const wasBusy = useRef(false)
  useEffect(() => {
    if (wasBusy.current && !busy) submitButton.current?.focus()
    wasBusy.current = busy
  }, [busy])
  const altHint = !alt.trim() && kind !== "pdf"

  // The medium once the host has it: a second submit after a refused insert only inserts, it does not upload the file again.
  const [uploaded, setUploaded] = useState<MarkdownMedium | null>(null)

  const submit = async (insert: boolean) => {
    const meta = { title: `${title.trim() || base}${extension}`, alt: alt.trim(), caption: caption.trim() }
    setError(null)
    if (uploaded) return place(uploaded, meta, insert)
    const signal = abort.start()
    setProgress(0)
    let medium: MarkdownMedium
    try {
      medium = await media.upload(file, meta, { signal, onProgress: (fraction) => !signal.aborted && setProgress(fraction) })
    } catch (failure) {
      if (signal.aborted) return
      media.onError?.(failure, "upload", file)
      setError(labels.uploadError)
      setProgress(null)
      return
    }
    // A late answer after cancel, close or unmount writes nothing.
    if (signal.aborted) return
    setProgress(null)
    // Kept also when its address is refused: a second submit says so again and does not upload the file a second time.
    setUploaded(medium)
    place(medium, meta, insert)
  }

  const place = (medium: MarkdownMedium, meta: MarkdownMediaMeta, insert: boolean) => {
    if (!writableAddress(medium.url)) {
      media.onError?.(new Error("The address of the uploaded medium is not allowed."), "upload", file)
      return setError(labels.refusedUrl)
    }
    if (!insert) return onDone(false)
    const result = text.insert(medium.url, { title: medium.title || meta.title, alt: medium.alt ?? meta.alt, caption: medium.caption ?? meta.caption }, mode)
    if (result !== "inserted") return setError(result === "address" ? labels.refusedUrl : labels.insertRefused)
    onDone(true)
  }

  return (
    <form
      className="flex flex-col gap-4"
      aria-busy={busy || undefined}
      onSubmit={(event) => {
        // The dialog is drawn in a portal, but a submit event goes up the React tree to a form of the host around the editor.
        event.preventDefault()
        event.stopPropagation()
        if (!busy) void submit(true)
      }}
    >
      {counter && <p className="text-sm font-medium text-text-muted">{counter}</p>}
      <FileLine name={file.name} size={file.size} labels={labels} />
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3 border-0 p-0">
        <TitleField value={title} onChange={setTitle} extension={extension} label={labels.titleField} />
        <div className="flex flex-col gap-1 text-sm">
          <label htmlFor={`${id}-alt`} className="font-medium">
            {labels.altField}
          </label>
          <input id={`${id}-alt`} value={alt} onChange={(event) => setAlt(event.target.value)} className={INPUT} aria-describedby={altHint ? `${id}-hint` : undefined} autoComplete="off" />
          {altHint && (
            <span id={`${id}-hint`} className="text-text-muted">
              {labels.altHint}
            </span>
          )}
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium">
          {labels.captionField}
          <input value={caption} onChange={(event) => setCaption(event.target.value)} className={INPUT} autoComplete="off" />
        </label>
        <fieldset className="flex flex-wrap gap-4 border-0 p-0 text-sm">
          <legend className="mb-1 font-medium">{labels.display}</legend>
          {(["inline", "link"] as const).map((value) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name={`${id}-mode`} value={value} checked={mode === value} onChange={() => setMode(value)} className={FOCUS} />
              {labels[value]}
            </label>
          ))}
        </fieldset>
      </fieldset>
      {busy && <Progress fraction={progress} label={labels.progress} />}
      {error && (
        <p role="alert" className={ERROR}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {busy && (
          <CancelButton
            label={labels.cancel}
            onCancel={() => {
              abort.abort()
              setProgress(null)
            }}
          />
        )}
        {fromList && (
          <button type="button" className={BUTTON} disabled={busy} onClick={() => void submit(false)}>
            {labels.uploadOnly}
          </button>
        )}
        <button ref={submitButton} type="submit" className={PRIMARY} disabled={busy}>
          {labels.upload}
        </button>
      </div>
    </form>
  )
}

// ---- View "replace" -------------------------------------------------------------------------------------------------------------

const KIND_ACCEPT: Record<MediaKind, string> = { image: "image/*", video: "video/*", pdf: "application/pdf,.pdf" }

type ReplaceViewProps = { medium?: MarkdownMedium; media: MarkdownMediaAdapter; labels: MarkdownMediaLabels; references: MediaReferences; text: MediaText; onView: (view: MediaView | null) => void }

function ReplaceView({ medium, media, labels, references, text, onView }: ReplaceViewProps) {
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useAbort()
  const view = useRef<HTMLDivElement>(null)
  if (!medium || !media.replace) return <p className="text-sm text-text-muted">{labels.unknown}</p>
  const count = referenceCount(references, medium.url)
  const kindName = labels.kind[medium.kind]

  const pick = async (file: File) => {
    setError(null)
    const reason = refusal(file, KIND_ACCEPT[medium.kind], media.maxSize, medium.kind)
    if (reason) return setError(reason === "size" ? labels.refusedSize(file.name, labels.size(media.maxSize!)) : labels.replaceKind(kindName))
    const signal = abort.start()
    setProgress(0)
    let next: MarkdownMedium
    try {
      next = await media.replace!(medium.id, file, { signal, onProgress: (fraction) => !signal.aborted && setProgress(fraction) })
    } catch (failure) {
      if (signal.aborted) return
      media.onError?.(failure, "replace", file)
      setProgress(null)
      return setError(labels.rowError)
    }
    if (signal.aborted) return
    setProgress(null)
    const url = writableAddress(next.url)
    if (!url) {
      media.onError?.(new Error("The address of the new file is not allowed."), "replace", file)
      return setError(labels.refusedUrl)
    }
    if (url !== medium.url) text.rewrite((current, source) => urlChanges(current, source, medium.url, url))
    onView({ name: "list" })
  }

  return (
    <div ref={view} className="flex flex-col gap-4" aria-busy={progress !== null || undefined}>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{labels.currentFile}</p>
        <FileLine name={medium.title} size={medium.size ?? 0} labels={labels} />
      </div>
      <p className="text-sm">{labels.replaceHint(count)}</p>
      {progress === null ? (
        <DropZone accept={KIND_ACCEPT[medium.kind]} multiple={false} labels={labels} onFiles={([file]) => void pick(file!)} hint={<p>{labels.replaceKind(kindName)}</p>} />
      ) : (
        <div className="flex items-center gap-3">
          <Progress fraction={progress} label={labels.progress} />
          <CancelButton
            label={labels.cancel}
            onCancel={() => {
              abort.abort()
              setProgress(null)
              requestAnimationFrame(() => view.current?.querySelector<HTMLButtonElement>("button")?.focus())
            }}
          />
        </div>
      )}
      {error && (
        <p role="alert" className={ERROR}>
          {error}
        </p>
      )}
    </div>
  )
}

// ---- View "list" ----------------------------------------------------------------------------------------------------------------

type RowState = { busy?: boolean; error?: boolean; retry?: () => void; captionRefused?: boolean }

type ListViewProps = {
  media: MarkdownMediaAdapter
  labels: MarkdownMediaLabels
  mediaLabels?: Partial<MediaLabels>
  references: MediaReferences
  edit?: string
  text: MediaText
  onView: (view: MediaView | null) => void
  onPreview: (url: string, focus: string) => void
  place: React.RefObject<{ scroll: number; focus: string } | null>
  body: React.RefObject<HTMLDivElement | null>
  renderMedia?: MarkdownMediaRenderer
}

type Row = { key: string; medium?: MarkdownMedium; url: string; title: string; kind: MediaKind; alt: string; caption: string; count: number }

function ListView({ media, labels, mediaLabels, renderMedia, references, edit, text, onView, onPreview, place, body }: ListViewProps) {
  const [filter, setFilter] = useState<"all" | "unused">("all")
  const [shown, setShown] = useState(ROW_BUDGET)
  const [expanded, setExpanded] = useState<string | null>(edit ?? null)
  const [confirm, setConfirm] = useState<string | null>(null)
  // After an inline edit or confirmation closes, the focus goes back to the button of the row that opened it.
  const refocus = useRef<{ id: string; action: "edit" | "delete" } | null>(null)
  useEffect(() => {
    const target = refocus.current
    if (!target) return
    refocus.current = null
    list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(`id:${target.id}`)}"] [data-action="${target.action}"]`)?.focus()
  })
  const [confirmUnused, setConfirmUnused] = useState(false)
  const [rows, setRows] = useState<ReadonlyMap<string, RowState>>(new Map())
  const list = useRef<HTMLUListElement>(null)
  const status = media.status ?? "ready"

  const setRow = (id: string, row: RowState | null) =>
    setRows((current) => {
      const next = new Map(current)
      if (row) next.set(id, row)
      else next.delete(id)
      return next
    })

  // One pass over the items and one over the references: the counts come from the map of the references, not from a walk per item.
  const all = useMemo<Row[]>(() => {
    const known = new Set<string>()
    const out: Row[] = []
    for (const medium of media.items) {
      known.add(medium.url)
      out.push({ key: `id:${medium.id}`, medium, url: medium.url, title: medium.title, kind: medium.kind, alt: medium.alt, caption: medium.caption, count: referenceCount(references, medium.url) })
    }
    for (const [url, found] of references.media) {
      if (!known.has(url)) out.push({ key: `url:${url}`, url, title: found.title, kind: found.kind, alt: found.alt, caption: found.caption, count: referenceCount(references, url) })
    }
    return out
  }, [media.items, references])
  const unused = all.filter((row) => row.medium && row.count === 0)
  const visible = filter === "unused" ? unused : all

  // Back from the preview: the scroll position and the focus of the row that opened it.
  useEffect(() => {
    const saved = place.current
    if (!saved) return
    place.current = null
    const restore = () => {
      if (body.current) body.current.scrollTop = saved.scroll
    }
    restore()
    list.current?.querySelector<HTMLElement>(`[data-preview="${CSS.escape(saved.focus)}"]`)?.focus({ preventScroll: true })
    // The dialog changes its size back from the preview after this render; the position is set again once that layout is done.
    requestAnimationFrame(restore)
  }, [])

  // Opened for one medium (edit at a medium in the text): show its row.
  useEffect(() => {
    if (!edit) return
    const index = all.findIndex((row) => row.medium?.id === edit)
    if (index >= shown) setShown(index + 1)
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(`id:${edit}`)}"] input`)?.focus())
  }, [edit])

  // Rows whose last edit could not write its caption into the text: they say so after the call.
  const notices = useRef(new Set<string>())
  const run = (medium: MarkdownMedium, action: () => Promise<void>, after?: () => void) => {
    const attempt = async () => {
      setRow(medium.id, { busy: true })
      try {
        await action()
        setRow(medium.id, notices.current.delete(medium.id) ? { captionRefused: true } : null)
        after?.()
      } catch {
        setRow(medium.id, { error: true, retry: attempt })
      }
    }
    return attempt()
  }

  // An unused medium has no reference, so its removal needs no rewrite of the text: only the host call, at most REMOVE_CONCURRENCY at once.
  const removeUnused = () => {
    setConfirmUnused(false)
    const queue = unused.map((row) => row.medium!)
    const worker = async () => {
      for (let medium = queue.shift(); medium; medium = queue.shift()) {
        const target = medium
        await run(target, async () => {
          try {
            await media.remove!(target.id)
          } catch (error) {
            media.onError?.(error, "remove")
            throw error
          }
        })
      }
    }
    for (let at = 0; at < Math.min(REMOVE_CONCURRENCY, queue.length); at++) void worker()
  }

  if (status === "loading") {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-2">
        <p className="text-sm text-text-muted">{labels.loading}</p>
        {[0, 1, 2].map((at) => (
          <div key={at} className="h-16 animate-pulse rounded-md bg-inset motion-reduce:animate-none" />
        ))}
      </div>
    )
  }
  if (status === "error") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className={ERROR}>{labels.loadError}</p>
        {media.onRetry && (
          <button type="button" className={BUTTON} onClick={media.onRetry}>
            {labels.retry}
          </button>
        )}
      </div>
    )
  }

  const addButton = (
    <button type="button" className={PRIMARY} onClick={() => onView({ name: "add", files: [], fromList: true })}>
      {labels.addMedia}
    </button>
  )

  if (all.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <p className="text-sm text-text-muted">{labels.empty}</p>
        {addButton}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={labels.filter} className="flex">
          {(["all", "unused"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={cn(BUTTON, "rounded-none first:rounded-l-md last:rounded-r-md aria-pressed:bg-brand-soft aria-pressed:font-medium")}
            >
              {value === "all" ? labels.filterAll : labels.filterUnused}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {media.remove && unused.length > 0 && !confirmUnused && (
          <button type="button" className={BUTTON} onClick={() => setConfirmUnused(true)}>
            {labels.deleteUnused}
          </button>
        )}
        {addButton}
      </div>
      {confirmUnused && (
        <Confirm
          question={labels.removeUnusedQuestion(unused.map((row) => row.title))}
          labels={labels}
          onConfirm={removeUnused}
          onCancel={() => setConfirmUnused(false)}
        />
      )}
      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-sm text-text-muted">{labels.emptyFiltered}</p>
          <button type="button" className={BUTTON} onClick={() => setFilter("all")}>
            {labels.resetFilter}
          </button>
        </div>
      ) : (
        <ul ref={list} className="m-0 flex list-none flex-col gap-2 p-0">
          {visible.slice(0, shown).map((row) => (
            <ListRow
              key={row.key}
              row={row}
              state={row.medium ? rows.get(row.medium.id) : undefined}
              media={media}
              labels={labels}
              mediaLabels={mediaLabels}
              // `renderMedia` gets allowed addresses only; an item with another address shows as text, as before.
              thumbnail={!isAllowedSrc(row.url) || renderMedia?.({ embed: true, src: row.url, kind: row.kind, title: row.title, alt: row.alt, caption: row.caption }, false) === undefined}
              expanded={!!row.medium && expanded === row.medium.id}
              confirming={!!row.medium && confirm === row.medium.id}
              onPreview={() => onPreview(row.url, row.key)}
              onInsert={(mode) => {
                const meta = { title: row.title, alt: row.alt, caption: row.caption }
                if (text.insert(row.url, meta, mode) === "inserted") onView(null)
                else setRow(row.medium!.id, { error: true })
              }}
              onEdit={() => (setConfirm(null), setExpanded(row.medium!.id))}
              onCancelEdit={() => {
                refocus.current = { id: row.medium!.id, action: "edit" }
                setExpanded(null)
              }}
              onSave={(next) => {
                const medium = row.medium!
                const previous = { title: medium.title, alt: medium.alt, caption: medium.caption }
                run(
                  medium,
                  async () => {
                    let saved: MarkdownMedium
                    try {
                      saved = await media.update!(medium.id, next)
                    } catch (error) {
                      media.onError?.(error, "update")
                      throw error
                    }
                    // The text says what the host stored, which may differ from what was typed (trimmed, shortened).
                    // A field the host left out (untyped JSON) keeps the value that was sent.
                    const field = (value: unknown, sent: string) => (typeof value === "string" ? value : sent)
                    const stored = { title: field(saved?.title, next.title), alt: field(saved?.alt, next.alt), caption: field(saved?.caption, next.caption) }
                    let refused = false
                    text.rewrite((current, source) => metaChanges(current, source, medium.url, previous, stored, () => (refused = true)))
                    if (refused) notices.current.add(medium.id)
                  },
                  () => {
                    refocus.current = { id: medium.id, action: "edit" }
                    setExpanded(null)
                  },
                )
              }}
              onReplace={() => onView({ name: "replace", id: row.medium!.id, fromList: true })}
              onDelete={() => (setExpanded(null), setConfirm(row.medium!.id))}
              onCancelDelete={() => {
                refocus.current = { id: row.medium!.id, action: "delete" }
                setConfirm(null)
              }}
              onConfirmDelete={() => {
                setConfirm(null)
                run(row.medium!, () => removeMedium(media, text, row.medium!))
              }}
            />
          ))}
        </ul>
      )}
      {visible.length > shown && (
        <div className="flex items-center justify-between gap-2 text-sm text-text-muted">
          <span>{labels.shownOf(shown, visible.length)}</span>
          <button type="button" className={BUTTON} onClick={() => setShown(shown + ROW_BUDGET)}>
            {labels.showMore}
          </button>
        </div>
      )}
    </div>
  )
}

export function Confirm({ question, labels, onConfirm, onCancel }: { question: string; labels: MarkdownMediaLabels; onConfirm: () => void; onCancel: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null)
  // The question takes the focus away from the button that asked, so the cancel button takes it: Enter never removes by accident.
  useEffect(() => cancel.current?.focus(), [])
  return (
    <div role="group" aria-label={question} className="flex flex-col gap-2 rounded-md border border-status-danger bg-canvas p-3 text-sm">
      <p>{question}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button ref={cancel} type="button" className={BUTTON} onClick={onCancel}>
          {labels.cancel}
        </button>
        <button type="button" className={DANGER} onClick={onConfirm}>
          {labels.remove}
        </button>
      </div>
    </div>
  )
}

type ListRowProps = {
  row: Row
  state?: RowState
  media: MarkdownMediaAdapter
  labels: MarkdownMediaLabels
  mediaLabels?: Partial<MediaLabels>
  expanded: boolean
  confirming: boolean
  onPreview: () => void
  onInsert: (mode: InsertMode) => void
  onEdit: () => void
  onCancelEdit: () => void
  onSave: (meta: MarkdownMediaMeta) => void
  onReplace: () => void
  onDelete: () => void
  onCancelDelete: () => void
  onConfirmDelete: () => void
  /** False for a medium the host draws itself (`renderMedia`): it is not loaded here. */
  thumbnail: boolean
}

function ListRow({ row, state, media, labels, mediaLabels, thumbnail, expanded, confirming, ...on }: ListRowProps) {
  const busy = !!state?.busy
  const known = !!row.medium
  const modes: InsertMode[] = defaultMode(row.kind) === "inline" ? ["inline", "link"] : ["link", "inline"]
  return (
    <li data-row={row.key} aria-busy={busy || undefined} className="flex flex-col gap-2 rounded-md border border-border p-2">
      <div className="flex min-w-0 gap-3">
        {/* The thumbnail repeats the title for the eye only: it takes no focus and says nothing to a screen reader. */}
        <div inert aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded bg-inset [&_canvas]:max-h-16 [&_img]:max-h-16 [&_img]:object-contain [&_video]:max-h-16">
          {thumbnail && <MediaFigure src={row.url} kind={row.kind} alt={row.alt} labels={mediaLabels} />}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
          <p className="truncate font-medium" title={row.title}>
            {row.title}
          </p>
          <p className="flex flex-wrap gap-x-2 text-xs text-text-muted">
            <span>{labels.kind[row.kind]}</span>
            {row.medium?.size !== undefined && <span>{labels.size(row.medium.size)}</span>}
            <span className={row.count === 0 ? "font-medium text-status-warning" : undefined}>{row.count === 0 ? labels.notUsed : labels.uses(row.count)}</span>
            {!known && <span className="font-medium">{labels.unknown}</span>}
          </p>
          <p className="truncate text-xs" title={row.alt || undefined}>
            {row.alt || <span className="text-text-muted">{labels.noAlt}</span>}
          </p>
          <p className="truncate text-xs" title={row.caption || undefined}>
            {row.caption || <span className="text-text-muted">{labels.noCaption}</span>}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" data-preview={row.key} className={SMALL} onClick={on.onPreview} aria-label={`${labels.preview}: ${row.title}`}>
          {labels.preview}
        </button>
        {known && (
          <>
            {/* A host address the writers refuse (data:, a script, another host by //) offers no insert. */}
            {writableAddress(row.url) &&
              modes.map((mode) => (
              <button key={mode} type="button" className={SMALL} disabled={busy} onClick={() => on.onInsert(mode)}>
                {mode === "inline" ? labels.insertInline : labels.insertLink}
              </button>
            ))}
            {/* The kit link: another origin opens in a new tab instead of taking the editor away; a refused address gets none. */}
            {isAllowedSrc(row.url) && (
              <DownloadLink href={row.url} name={row.title} className="h-7 px-2 py-0 text-xs">
                {labels.download}
              </DownloadLink>
            )}
            {media.update && (
              <button type="button" data-action="edit" className={SMALL} disabled={busy} aria-expanded={expanded} onClick={expanded ? on.onCancelEdit : on.onEdit}>
                {labels.edit}
              </button>
            )}
            {media.replace && (
              <button type="button" className={SMALL} disabled={busy} onClick={on.onReplace}>
                {labels.replace}
              </button>
            )}
            {media.remove && (
              <button type="button" data-action="delete" className={SMALL} disabled={busy} onClick={on.onDelete}>
                {labels.delete}
              </button>
            )}
          </>
        )}
      </div>
      {expanded && row.medium && <EditForm medium={row.medium} count={row.count} busy={busy} labels={labels} onSave={on.onSave} onCancel={on.onCancelEdit} />}
      {confirming && <Confirm question={labels.removeQuestion(row.title, row.count)} labels={labels} onConfirm={on.onConfirmDelete} onCancel={on.onCancelDelete} />}
      {state?.captionRefused && (
        <p role="status" className="text-sm text-status-warning">
          {labels.captionRefused}
        </p>
      )}
      {state?.error && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <p className={ERROR}>{labels.rowError}</p>
          {state.retry && (
            <button type="button" className={SMALL} onClick={state.retry}>
              {labels.retry}
            </button>
          )}
        </div>
      )}
    </li>
  )
}

function EditForm({ medium, count, busy, labels, onSave, onCancel }: { medium: MarkdownMedium; count: number; busy: boolean; labels: MarkdownMediaLabels; onSave: (meta: MarkdownMediaMeta) => void; onCancel: () => void }) {
  const { base, extension } = splitName(medium.title)
  const [title, setTitle] = useState(base)
  const [alt, setAlt] = useState(medium.alt)
  const [caption, setCaption] = useState(medium.caption)
  return (
    <form
      className="flex flex-col gap-3 border-t border-border pt-2"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        if (!busy) onSave({ title: `${title.trim() || base}${extension}`, alt: alt.trim(), caption: caption.trim() })
      }}
    >
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3 border-0 p-0">
        <TitleField value={title} onChange={setTitle} extension={extension} label={labels.titleField} />
        <label className="flex flex-col gap-1 text-sm font-medium">
          {labels.altField}
          <input value={alt} onChange={(event) => setAlt(event.target.value)} className={INPUT} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          {labels.captionField}
          <input value={caption} onChange={(event) => setCaption(event.target.value)} className={INPUT} autoComplete="off" />
        </label>
      </fieldset>
      <p className="text-sm text-text-muted">{labels.adjusted(count)}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={BUTTON} disabled={busy} onClick={onCancel}>
          {labels.cancel}
        </button>
        <button type="submit" className={PRIMARY} disabled={busy}>
          {labels.save}
        </button>
      </div>
    </form>
  )
}
