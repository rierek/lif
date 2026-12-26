import { defaultKeymap, history, historyKeymap } from "@codemirror/commands"
import { Annotation, Compartment, EditorState, Transaction, type Extension } from "@codemirror/state"
import { EditorView, keymap, placeholder as placeholderExtension } from "@codemirror/view"
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { labelTexts, type MarkdownMediaRenderer, type MarkdownProfile, type MarkdownViewLabels, type MediaLabels } from "@/components/markdown/markdown"

import { blockLabels, mediaRenderer } from "./markdown-blocks"
import { markdownCommandList, openMediaDialog, type MarkdownToolbarLabels } from "./markdown-command-list"
import { canInsertBlock, insertBlock, markdownCommands, treeOf } from "./markdown-commands"
import { labelKey } from "./markdown-dialog-kit"
import { markdownLanguage } from "./markdown-language"
import type { MarkdownLinkSource } from "./markdown-link"
import { mediaActions, mediaItemsChanged, markdownLivePreview, MAX_LINE_DECORATIONS, previewLabels, previewProfile } from "./markdown-live-preview"
import { remember, takeEcho, type Report } from "./markdown-echo"
import { embedMarkdown, linkMarkdown, mediaReferences, referenceCount, type MarkdownMediaAdapter } from "./markdown-media"
import { MarkdownMediaDialog, removeMedium, type MediaText, type MediaView } from "./markdown-media-dialog"
import type { MediaActions } from "./markdown-media-figure"
import { withMediaDefaults, type MarkdownMediaLabels } from "./markdown-media-labels"
import { insertAtQuery, markdownSlash, type MarkdownSlashLabels, type SlashSource, type TemplatePick } from "./markdown-slash"
import { MarkdownTemplateForm } from "./markdown-template-form"
import { MarkdownTemplateManager, type MarkdownTemplateStart } from "./markdown-template-manager"
import { withTemplateDefaults, type MarkdownTemplateLabels } from "./markdown-template-labels"
import type { MarkdownTemplate, MarkdownTemplateDraft, MarkdownTemplateOp, MarkdownTemplates } from "./markdown-templates"
import { MarkdownToolbar, type MarkdownToolbarProps, type MarkdownToolbarTemplateEntry } from "./markdown-toolbar"

const NO_TEMPLATES: readonly MarkdownTemplate[] = []

/**
 * The texts of the editor: the toolbar and its menus, the slash list and the form of a template, and the box of a task in the text.
 * They are texts of the host, in its language.
 * The widgets of a table of contents and of a Mermaid diagram are drawn by the components of `MarkdownView`, so their texts are its own:
 * `tocTitle`, `diagramLoading`, `diagramError`, and the copy texts of a code block (`copyCode`, `copied`) that the view components take.
 */
type MarkdownEditorLabels = MarkdownToolbarLabels &
  MarkdownSlashLabels &
  MarkdownViewLabels & {
    /** The accessible name of the box of a task in the text, for example "Task done". */
    checkbox: string
    /** The texts of the media shown in the text: loading, errors and the preview dialog. Optional (English defaults). A new object with the same texts changes nothing. */
    media?: Partial<MediaLabels>
    /** The texts of the media dialog, the media commands and the actions at a medium in the text. Optional (English defaults). */
    mediaManager?: Partial<MarkdownMediaLabels>
    /** The texts of the template dialog and of its entries in the Insert menu. Optional (English defaults): a host without templates passes nothing. */
    templateManager?: Partial<MarkdownTemplateLabels>
  }

type MarkdownEditorHandle = { focus(): void }

type MarkdownEditorProps = {
  /** LF-normalised Markdown. Controlled: a change from outside replaces the document, and `onChange` stays silent for it. */
  value: string
  /** The Markdown after an edit of the user, with LF line breaks. Not called at mount and not for a change of `value`. */
  onChange: (markdown: string) => void
  /** The focus left the editor. */
  onBlur?: () => void
  labels: MarkdownEditorLabels
  /** `basic` reads inline text, links, lists and headings only, as in `MarkdownView`. Default `document`. */
  profile?: MarkdownProfile
  disabled?: boolean
  invalid?: boolean
  required?: boolean
  placeholder?: string
  /** Renders a hidden input with the value, for native form submission. */
  name?: string
  /** The `id` of the editable element, so a `<label htmlFor>` finds it. */
  id?: string
  "aria-label"?: string
  "aria-labelledby"?: string
  "aria-describedby"?: string
  className?: string
  /** More items for the toolbar, after the insert commands. Each gets a way to run a command on the editor; draw a button with `MarkdownToolbarButton`. */
  toolbarItems?: MarkdownToolbarProps["items"]
  /**
   * The media of this field. With it the toolbar shows the media button, the insert menu and the command list offer "add media", and a
   * pasted or dropped file opens the dialog to add it. Without it there is no media command and pasted or dropped files are ignored.
   */
  media?: MarkdownMediaAdapter
  /**
   * Draws a medium of the text in place of the default, as in `MarkdownView`; the replaced medium is not loaded. Keep it stable
   * (`useCallback`): a new function draws the media again.
   */
  renderMedia?: MarkdownMediaRenderer
  /**
   * The link completion of this field: typing `[[` opens a list of the options `search` returns for the text after it, and a pick
   * writes the `insert` of the option. Read on every search, so a new object on each render is fine. Without it `[[` is text.
   */
  links?: MarkdownLinkSource
  /**
   * The templates of this field: the slash list shows them after the commands, and the Insert menu opens the dialog to pick one, to save
   * the selection as one and to manage them. Controlled by the host: the editor stores nothing and reads `items`; it offers each entry
   * only with the function behind it (`create`, `update`, `remove`). A body with `{{name}}` fields opens a small form on pick. The
   * slash list and the dialog are not in the profile `basic`.
   */
  templates?: MarkdownTemplates
  /** `focus()` puts the focus into the text. */
  ref?: React.Ref<MarkdownEditorHandle>
}

/** Marks the replacement of the document for a new `value`: the listener does not report it. */
const external = Annotation.define<boolean>()

// Structure only, no colours: a colour reaches the text through the classes of the decorations and the colour of the field.
// CodeMirror styles are not in a CSS layer, so they win over utilities; these rules take their place.
const shell = EditorView.theme({
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "1.6" },
  ".cm-content": { padding: "0.5rem 0.75rem", minHeight: "6rem", caretColor: "currentColor" },
  ".cm-line": { padding: "0" },
  ".cm-placeholder": { color: "var(--text-muted)" },
})

/**
 * A Markdown field with a live preview: the text is the Markdown itself, drawn as the view draws it, and the markup of the construct
 * under the caret shows for editing. The editor is a CodeMirror 6 view on the Lezer parser of `MarkdownView`, in a controlled field.
 */
function MarkdownEditor({
  value,
  onChange,
  onBlur,
  labels,
  profile = "document",
  disabled,
  invalid,
  required,
  placeholder,
  name,
  id,
  className,
  toolbarItems,
  media,
  renderMedia,
  links,
  templates,
  ref,
  ...aria
}: MarkdownEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [toolbarState, setToolbarState] = useState<EditorState | null>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef(onChange)
  const [compartment] = useState(() => new Compartment())
  const applied = useRef<Extension | null>(null)
  const [historyCompartment] = useState(() => new Compartment())
  // The slash list reads the commands, the templates and the labels from this ref, so a new list of templates never rebuilds the list.
  const slashSource = useRef<SlashSource>({ commands: [], templates: NO_TEMPLATES, labels, onTemplate: () => {} })
  const slash = useMemo(() => markdownSlash(slashSource, labels.slash), [labels.slash])
  const [pending, setPending] = useState<TemplatePick | null>(null)
  // The template dialog: the entry that opened it, the text that was selected then, and a key that makes every opening a new dialog.
  const [templateDialog, setTemplateDialog] = useState<{ start: MarkdownTemplateStart; selection: string; key: number } | null>(null)
  const templateKeys = useRef(0)
  // The texts reported by `onChange` that the host has not passed back yet, oldest first, as length and hash (see `markdown-echo` and the
  // effect for a new `value`).
  const reported = useRef<Report[]>([])
  // CodeMirror reads CR, LF and CRLF as a line break and holds LF, so the value is compared and submitted that way.
  const normalised = value.replace(/\r\n?/g, "\n")

  useEffect(() => {
    latest.current = onChange
    // The media commands join the slash list with the media of the field; the list itself leaves out a read-only field. `basic` has no
    // slash list: the extension is there for the links alone, so it gets no entry.
    const basic = profile === "basic"
    slashSource.current = {
      commands: basic ? [] : markdownCommandList(labels, media && !disabled ? manager : undefined),
      templates: basic ? NO_TEMPLATES : (templates?.items ?? NO_TEMPLATES),
      labels,
      onTemplate: setPending,
      links,
    }
  })
  const hasLinks = !!links

  const ariaLabel = aria["aria-label"]
  const ariaLabelledby = aria["aria-labelledby"]
  const ariaDescribedby = aria["aria-describedby"]
  const { checkbox, copyCode, copied, tocTitle, diagramLoading, diagramError } = labels
  // The media labels enter by their texts, as `checkbox` does: a host usually builds a new object on every render, and a new object must not redraw the media.
  const mediaKey = labelTexts(labels.media)
  const mediaLabels = useRef({ key: mediaKey, value: labels.media })
  if (mediaLabels.current.key !== mediaKey) mediaLabels.current = { key: mediaKey, value: labels.media }
  const mediaTexts = mediaLabels.current.value
  const managerKey = labelKey(labels.mediaManager)
  // The manager labels enter by their texts as well: the facet below draws every medium again when they change.
  const manager = useMemo(() => withMediaDefaults(labels.mediaManager), [managerKey])
  // The template labels enter by their texts, as the manager labels do: a new object with the same texts changes nothing.
  const templateKey = labelKey(labels.templateManager)
  const templateTexts = useMemo(() => withTemplateDefaults(labels.templateManager), [templateKey])
  const [mediaView, setMediaView] = useState<MediaView | null>(null)
  const adapter = useRef(media)
  adapter.current = media
  // The element that had the focus before the dialog opened; null after an insert, which puts the focus in the text.
  const returnTo = useRef<HTMLElement | null>(null)

  const openMedia = useCallback((next: MediaView) => {
    if (!adapter.current) return
    const active = document.activeElement
    returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null
    setMediaView(next)
  }, [])

  const text = useMemo<MediaText>(
    () => ({
      insert: (url, meta, mode) => {
        const instance = view.current
        const written = mode === "inline" ? embedMarkdown(url, meta) : linkMarkdown(url, meta)
        if (!instance || !written) return "address"
        if (mode === "inline") {
          if (!insertBlock(written, { caret: "after" })(instance)) return "place"
        } else {
          const { from, to } = instance.state.selection.main
          instance.dispatch({ changes: { from, to, insert: written }, selection: { anchor: from + written.length }, scrollIntoView: true, userEvent: "input" })
        }
        returnTo.current = null
        return "inserted"
      },
      rewrite: (build) => {
        const instance = view.current
        if (!instance) return
        const source = instance.state.doc.toString()
        const changes = build(mediaReferences(treeOf(instance.state), source), source)
        // Outside the undo history: undo never brings back a reference to a removed file, nor an alt text the host no longer has.
        if (changes.length) instance.dispatch({ changes, annotations: Transaction.addToHistory.of(false) })
      },
    }),
    [],
  )

  const canEdit = !!media?.update
  const canReplace = !!media?.replace
  const canRemove = !!media?.remove
  const items = media?.items
  // The media by URL, read when a medium draws or acts: a new `items` array does not reconfigure the editor and redraw every medium.
  const byUrl = useMemo(() => new Map((items ?? []).map((item) => [item.url, item])), [items])
  const mediaByUrl = useRef(byUrl)
  mediaByUrl.current = byUrl
  // New items: the media in the text look their medium up again (the action group appears for media the host listed late).
  useEffect(() => {
    view.current?.dispatch({ effects: mediaItemsChanged.of(null) })
  }, [byUrl])
  const hasMedia = !!media
  const actions = useMemo<MediaActions | null>(() => {
    if (!hasMedia) return null
    return {
      labels: manager,
      find: (url) => mediaByUrl.current.get(url),
      count: (url) => {
        const instance = view.current
        return instance ? referenceCount(mediaReferences(treeOf(instance.state), instance.state.doc.toString()), url) : 0
      },
      edit: canEdit ? (id) => openMedia({ name: "list", edit: id }) : undefined,
      replace: canReplace ? (id) => openMedia({ name: "replace", id, fromList: false }) : undefined,
      // The medium and its confirmation leave the text with the removal: the focus goes into the editor, not to the page.
      remove: canRemove ? (medium) => removeMedium(adapter.current!, text, medium).then(() => view.current?.focus()) : undefined,
    }
  }, [hasMedia, manager, canEdit, canReplace, canRemove, openMedia, text])
  // What follows the props: the language, the labels, the attributes of the editable element, `disabled` and the placeholder.
  const dynamic = useMemo<Extension>(
    () => [
      markdownLanguage(profile),
      previewLabels.of({ checkbox, media: mediaTexts }),
      previewProfile.of(profile),
      mediaActions.of(disabled ? null : actions),
      mediaRenderer.of(renderMedia),
      blockLabels.of({ copyCode, copied, tocTitle, diagramLoading, diagramError }),
      EditorView.contentAttributes.of({
        ...(id && { id }),
        ...(ariaLabel && { "aria-label": ariaLabel }),
        ...(ariaLabelledby && { "aria-labelledby": ariaLabelledby }),
        ...(ariaDescribedby && { "aria-describedby": ariaDescribedby }),
        ...(invalid && { "aria-invalid": "true" }),
        ...(required && { "aria-required": "true" }),
        ...(disabled && { "aria-disabled": "true" }),
      }),
      EditorView.editable.of(!disabled),
      EditorState.readOnly.of(!!disabled),
      placeholder ? placeholderExtension(placeholder) : [],
      profile === "basic" && !hasLinks ? [] : slash,
    ],
    [profile, checkbox, copyCode, copied, tocTitle, diagramLoading, diagramError, mediaTexts, actions, renderMedia, id, ariaLabel, ariaLabelledby, ariaDescribedby, invalid, required, disabled, placeholder, slash, hasLinks],
  )

  useEffect(() => {
    const instance = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          historyCompartment.of(history()),
          markdownCommands,
          keymap.of([...defaultKeymap, ...historyKeymap]),
          markdownLivePreview,
          // Files: with the media of the field a pasted or dropped file opens the dialog to add it; without, it is ignored. A paste that
          // carries text as well (a copy from an office program) stays a paste of text.
          EditorView.domEventHandlers({
            paste: (event, instance) => {
              const data = event.clipboardData
              if (!data?.files.length || data.types.includes("text/plain")) return false
              event.preventDefault()
              if (instance.state.readOnly) return true
              openMediaRef.current({ name: "add", files: [...data.files], fromList: false })
              return true
            },
            drop: (event, instance) => {
              const files = event.dataTransfer?.files
              if (!files?.length) return false
              event.preventDefault()
              if (instance.state.readOnly) return true
              openMediaRef.current({ name: "add", files: [...files], fromList: false })
              return true
            },
          }),
          EditorView.lineWrapping,
          shell,
          compartment.of(dynamic),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !update.transactions.some((tr) => tr.annotation(external))) {
              const text = update.state.sliceDoc()
              remember(reported.current, text)
              latest.current(text)
            }
            for (const tr of update.transactions) for (const effect of tr.effects) if (effect.is(openMediaDialog)) openMediaRef.current(effect.value === "add" ? { name: "add", files: [], fromList: false } : { name: "list" })
            // The toolbar draws from the state: it needs the next one when the text, the selection or a setting changed.
            if (update.docChanged || update.selectionSet || update.transactions.some((tr) => tr.effects.length)) setToolbarState(update.state)
          }),
        ],
      }),
    })
    view.current = instance
    setToolbarState(instance.state)
    applied.current = dynamic
    return () => {
      instance.destroy()
      view.current = null
    }
    // The view is made once. The props that change later reach it through the two effects below.
  }, [])

  useEffect(() => {
    if (applied.current === dynamic) return
    applied.current = dynamic
    view.current?.dispatch({ effects: compartment.reconfigure(dynamic) })
  }, [compartment, dynamic])

  useEffect(() => {
    const instance = view.current
    if (!instance) return
    const same = instance.state.doc.toString() === normalised
    // A text the editor reported itself, passed back late, is no change from outside, however late: the host has not caught up with the
    // later keys, and writing it would take them out of the text (and the pending slash list with them) until the next render. The echoes
    // come in the order of the reports, so the first match is the one: a text that repeats (a correction) has a later copy whose echo is
    // still to come. When the echo is the document itself the host has caught up; the reports after it stay, for a bounded time only,
    // because a host that batches never passes them back and a later reset to such a text must show (see `takeEcho`).
    const { echo, reports } = takeEcho(reported.current, normalised, same, performance.now())
    reported.current = reports
    if (same || echo) return
    // The document is a new one: the history of the old one would map its edits onto it. The extension leaves for the replacement and
    // comes back, which starts an empty history. A form for a template belongs to the old text, so it closes.
    reported.current = []
    setPending(null)
    instance.dispatch({ changes: { from: 0, to: instance.state.doc.length, insert: normalised }, annotations: external.of(true), effects: historyCompartment.reconfigure([]) })
    instance.dispatch({ effects: historyCompartment.reconfigure(history()) })
  }, [normalised, historyCompartment])

  const openMediaRef = useRef(openMedia)
  openMediaRef.current = openMedia
  // Without `media` an open dialog has nothing to show.
  if (!media && mediaView) setMediaView(null)
  // One dialog at a time: when the media dialog opens (a button, a paste, a drop), the template dialog gives way to it.
  if (mediaView && templateDialog) setTemplateDialog(null)

  // A field that is disabled, or has no slash list, takes no template: the form for one closes.
  const hasTemplates = !!templates
  useEffect(() => {
    if (disabled || profile === "basic" || !hasTemplates) {
      setPending(null)
      setTemplateDialog(null)
    }
  }, [disabled, profile, hasTemplates])

  useImperativeHandle(ref, () => ({ focus: () => view.current?.focus() }), [])

  // The entries of the Insert menu that open the template dialog. An entry exists only with the function behind it: no `templates`, no
  // entry; no `create`, no "Save as template"; none of `create`, `update` and `remove`, no "Manage templates".
  const templateEntries: MarkdownToolbarTemplateEntry[] = []
  if (templates && !disabled) {
    const openTemplates = (start: MarkdownTemplateStart) => {
      const instance = view.current
      if (!instance || instance.state.readOnly) return
      const { from, to } = instance.state.selection.main
      setPending(null)
      // One dialog at a time: the media dialog gives way to this one.
      setMediaView(null)
      setTemplateDialog({ start, selection: instance.state.sliceDoc(from, to), key: ++templateKeys.current })
    }
    templateEntries.push({ id: "insert", label: templateTexts.templateMenuInsert, onSelect: () => openTemplates("insert") })
    if (templates.create && toolbarState && !toolbarState.selection.main.empty) {
      templateEntries.push({ id: "save", label: templateTexts.templateMenuSave, onSelect: () => openTemplates("save") })
    }
    if (templates.create || templates.update || templates.remove) {
      templateEntries.push({ id: "manage", label: templateTexts.templateMenuManage, onSelect: () => openTemplates("manage") })
    }
  }

  return (
    <div
      ref={root}
      data-invalid={invalid ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      onBlur={(event) => {
        // The form of a template is a dialog outside the field: the focus is in the field's business while it is open.
        if (!pending && !templateDialog && !event.currentTarget.contains(event.relatedTarget)) onBlur?.()
      }}
      className={cn(
        "min-w-0 rounded-md border border-border-strong bg-canvas text-sm text-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring data-disabled:opacity-60 data-invalid:border-status-danger",
        className,
      )}
    >
      <MarkdownToolbar
        view={view}
        state={toolbarState}
        labels={labels}
        profile={profile}
        disabled={disabled}
        portal={root}
        items={toolbarItems}
        media={media ? { count: media.items.length, labels: manager } : undefined}
        templateEntries={templateEntries}
      />
      <div ref={host} />
      {media && (
        <MarkdownMediaDialog
          view={mediaView}
          onView={setMediaView}
          media={media}
          labels={manager}
          mediaLabels={mediaTexts}
          renderMedia={renderMedia}
          state={toolbarState}
          text={text}
          finalFocus={() => {
            const target = returnTo.current
            returnTo.current = null
            if (target?.isConnected) target.focus()
            else view.current?.focus()
            return false
          }}
        />
      )}
      {name ? <input type="hidden" name={name} value={normalised} /> : null}
      {pending ? (
        <MarkdownTemplateForm
          pick={pending}
          labels={labels}
          onConfirm={(text) => view.current && insertAtQuery(view.current, pending, text)}
          onClosed={() => setPending(null)}
          returnFocus={() => view.current?.focus()}
        />
      ) : null}
      {templateDialog && templates ? (
        <MarkdownTemplateManager
          key={templateDialog.key}
          start={templateDialog.start}
          selection={templateDialog.selection}
          templates={templates}
          labels={{ ...labels, ...templateTexts }}
          viewLabels={labels}
          renderMedia={renderMedia}
          onInsert={(text) => {
            const instance = view.current
            if (!instance) return false
            // At the selection of the moment: the text may have changed under the dialog (a new `value`), and the selection follows it.
            const { from, to } = instance.state.selection.main
            return insertAtQuery(instance, { from, to, query: instance.state.sliceDoc(from, to) }, text)
          }}
          canInsertBlock={() => !!view.current && canInsertBlock(view.current.state)}
          onClosed={() => setTemplateDialog((open) => (open?.key === templateDialog.key ? null : open))}
          returnFocus={() => view.current?.focus()}
        />
      ) : null}
    </div>
  )
}

export { MarkdownEditor, MAX_LINE_DECORATIONS }
export type { MarkdownEditorHandle, MarkdownEditorLabels, MarkdownEditorProps, MarkdownTemplate, MarkdownTemplateDraft, MarkdownTemplateLabels, MarkdownTemplateOp, MarkdownTemplates }
export type { MarkdownLinkOption, MarkdownLinkSource } from "./markdown-link"
export type { MarkdownMediaAdapter, MarkdownMediaMeta, MarkdownMedium, MarkdownMediaTransfer } from "./markdown-media"
export type { MarkdownMediaLabels } from "./markdown-media-labels"
