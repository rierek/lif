import { useEffect, useId, useMemo, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { Dialog } from "@/components/dialog/dialog"
import { MarkdownView, type MarkdownMediaRenderer, type MarkdownViewLabels } from "@/components/markdown/markdown"

import { BUTTON, DANGER, DialogKeys, ERROR, FOCUS, PRIMARY, SMALL, useSettleFocus } from "./markdown-dialog-kit"
import type { MarkdownSlashLabels } from "./markdown-slash"
import type { MarkdownTemplateLabels } from "./markdown-template-labels"
import { TemplateFieldForm } from "./markdown-template-form"
import {
  cutText,
  fillTemplate,
  fitLabel,
  filterTemplates,
  firstLine,
  hasLineBreak,
  LIST_LABEL_BUDGET,
  MAX_LABEL,
  MAX_TEMPLATE_FIELDS,
  nameFromSelection,
  PREVIEW_BUDGET,
  templateDefaults,
  templateFields,
  type MarkdownTemplate,
  type MarkdownTemplateDraft,
  type MarkdownTemplateOp,
  type MarkdownTemplates,
} from "./markdown-templates"
import { inputClass } from "./markdown-toolbar"

type ListMode = "pick" | "manage"

type View =
  | { name: "list" }
  | { name: "preview"; id: string }
  | { name: "save"; fromList: boolean }
  | { name: "edit"; id: string }
  | { name: "fill"; id: string; names: readonly string[]; values: Map<string, string> }

/** Which write is running, or failed, and for which template (a removal and a change name one). */
type Write = { op: MarkdownTemplateOp; id?: string }

export type MarkdownTemplateStart = "insert" | "save" | "manage"

type MarkdownTemplateManagerProps = {
  /** The entry that opened the dialog: "insert" and "manage" open the list, "save" opens the view to save the selection. */
  start: MarkdownTemplateStart
  /** The text that was selected when the dialog opened: the first content of "save" and the value of `{{selection}}`. */
  selection: string
  templates: MarkdownTemplates
  labels: MarkdownTemplateLabels & MarkdownSlashLabels
  /** For the preview of a body. */
  viewLabels: MarkdownViewLabels
  renderMedia?: MarkdownMediaRenderer
  /** Writes `text` at the selection of the editor, and tells whether it wrote. */
  onInsert: (text: string) => boolean
  /** Whether a body with several lines goes at the caret now. */
  canInsertBlock: () => boolean
  /** The dialog is gone (closed or done), after its exit. */
  onClosed: () => void
  /** Where the focus goes when the dialog closes: into the text. */
  returnFocus: () => void
}

/** The rows drawn at first and per "show more": a list of thousands of templates draws in steps. */
export const TEMPLATE_ROW_BUDGET = 100

/** The list shows a filter field from this many templates on. */
export const TEMPLATE_FILTER_FROM = 10

const TEXTAREA = `min-h-32 w-full min-w-0 resize-y rounded-md border border-border-strong bg-canvas px-2 py-1.5 font-mono text-sm text-text placeholder:text-text-muted aria-invalid:border-status-danger ${FOCUS}`

const EMPTY_DRAFT: MarkdownTemplateDraft = { label: "", body: "" }

const nameOf = (template: MarkdownTemplate) => cutText(template.label, LIST_LABEL_BUDGET)

/**
 * The dialog of the templates of a field: one `Dialog` with the views "list", "preview", "save", "edit" and "fill", never a dialog in a
 * dialog. The list is to pick from (`insert`) or to manage (`manage`: preview, edit, delete). The host owns the storage: after a write
 * resolves, the list shows what the host passes in `items`; this component keeps no copy and no entry of its own.
 */
function MarkdownTemplateManager({ start, selection, templates, labels, viewLabels, renderMedia, onInsert, canInsertBlock, onClosed, returnFocus }: MarkdownTemplateManagerProps) {
  const [open, setOpen] = useState(true)
  const [mode] = useState<ListMode>(start === "insert" ? "pick" : "manage")
  const [view, setView] = useState<View>(start === "save" ? { name: "save", fromList: false } : { name: "list" })
  const [nameCut, setNameCut] = useState(false)
  const [draft, setDraft] = useState<MarkdownTemplateDraft>(() => (start === "save" ? { label: nameFromSelection(selection), body: selection } : EMPTY_DRAFT))
  const [list, setList] = useState({ filter: "", shown: TEMPLATE_ROW_BUDGET })
  const [confirm, setConfirm] = useState<string | null>(null)
  const [busy, setBusy] = useState<Write | null>(null)
  const [failed, setFailed] = useState<Write | null>(null)
  const [notice, setNotice] = useState("")
  const formId = useId()
  const body = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // Where the list was when a row opened another view: "back" restores the scroll position and the focus of that control.
  const place = useRef<{ scroll: number; key: string } | null>(null)
  // False from the moment the dialog closes: what a write returns after that changes no state.
  const live = useRef(true)
  const writing = useRef(false)
  const latest = useRef(templates)
  const firstView = useRef(true)

  // The dialog opens from a menu entry, and the menu closes at the same time: the focus can stay on the entry (see `settleFocus`).
  useSettleFocus(body)
  useEffect(() => {
    latest.current = templates
  })
  useEffect(
    () => {
      // A strict-mode remount runs the cleanup and then the effect again: the dialog is alive after it.
      live.current = true
      return () => {
        live.current = false
      }
    },
    [],
  )

  const canCreate = !!templates.create
  const canUpdate = !!templates.update
  const canRemove = !!templates.remove
  const byId = useMemo(() => new Map(templates.items.map((template) => [template.id, template])), [templates.items])

  // A view whose template is gone (the host passed a new list) or whose write is gone (the host took it away) falls back to the list.
  const target = view.name === "preview" || view.name === "edit" || view.name === "fill" ? byId.get(view.id) : undefined
  const current: View = (view.name === "save" && !canCreate) || (view.name === "edit" && !canUpdate) || (view.name !== "list" && view.name !== "save" && !target) ? { name: "list" } : view
  // A view that falls back to the list is reset to it: an item with the same id that comes back must not pull the dialog into that view.
  useEffect(() => {
    if (current !== view) setView(current)
  }, [current, view])

  const close = () => {
    live.current = false
    setOpen(false)
  }

  const go = (next: View, from?: string) => {
    if (current.name === "list" && from) place.current = { scroll: body.current?.scrollTop ?? 0, key: from }
    // The control that holds the focus goes with the old view. The focus waits on the dialog itself first: when it is lost to the page
    // instead, the dialog takes it back by its own rule, and that can happen after the new view has put it on its control.
    body.current?.closest<HTMLElement>("[role=dialog]")?.focus()
    setFailed(null)
    setConfirm(null)
    setNotice("")
    setView(next)
  }

  // The focus follows the view: the first control of the new view. The list restores its own place (see `ListView`).
  useEffect(() => {
    if (firstView.current) {
      firstView.current = false
      return
    }
    if (current.name !== "list") body.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus()
    // The deps name the view: a new object of the same view does not move the focus.
  }, [current.name, "id" in current ? current.id : ""])


  /** Runs one write of the host: one at a time, and its result changes nothing after the dialog closed. Tells whether it succeeded here. */
  const write = async (op: MarkdownTemplateOp, id: string | undefined, run: () => Promise<unknown>): Promise<boolean> => {
    if (writing.current || !live.current) return false
    writing.current = true
    setBusy({ op, id })
    setFailed(null)
    try {
      await run()
      return live.current
    } catch (error) {
      if (live.current) setFailed({ op, id })
      // The host hears of it at once, also when the dialog closed meanwhile. A handler of the host that throws is reported to the page as
      // an error of its own: it must not turn this write into an unhandled rejection.
      try {
        latest.current.onError?.(error, op)
      } catch (thrown) {
        reportError(thrown)
      }
      return false
    } finally {
      writing.current = false
      if (live.current) setBusy(null)
    }
  }

  const insert = (template: MarkdownTemplate, from?: string) => {
    if (!live.current) return
    const names = templateFields(template.body).slice(0, MAX_TEMPLATE_FIELDS)
    if (names.length > 0) go({ name: "fill", id: template.id, names, values: templateDefaults(names, selection) }, from)
    else if (onInsert(template.body)) close()
  }

  const confirmFill = () => {
    if (current.name !== "fill" || !target || !live.current) return
    if (onInsert(fillTemplate(target.body, current.values))) close()
  }

  const submitDraft = async () => {
    const label = draft.label.trim()
    if (!label) return
    const patch = { label, body: draft.body }
    if (current.name === "save" && templates.create) {
      const create = templates.create
      if (await write("create", undefined, () => create(patch))) {
        if (current.fromList) go({ name: "list" })
        else close()
      }
    } else if (current.name === "edit" && templates.update) {
      const update = templates.update
      const id = current.id
      if (await write("update", id, () => update(id, patch))) go({ name: "list" })
    }
  }

  const removeTemplate = async (template: MarkdownTemplate) => {
    const remove = templates.remove
    if (!remove) return
    if (await write("remove", template.id, () => remove(template.id))) {
      setConfirm(null)
      setNotice(labels.templateRemoved(nameOf(template)))
      // The row is gone, or goes with the next list of the host: the focus waits on the list, and the notice is read out.
      listRef.current?.focus()
    }
  }

  const startEdit = (template: MarkdownTemplate, from: string) => {
    const label = fitLabel(template.label)
    // The field holds `MAX_LABEL` characters: a longer name is shortened here, and the author is told.
    setNameCut(label !== template.label)
    setDraft({ label, body: template.body })
    go({ name: "edit", id: template.id }, from)
  }

  const startCreate = (from: string) => {
    setNameCut(false)
    setDraft(EMPTY_DRAFT)
    go({ name: "save", fromList: true }, from)
  }

  const nameEmpty = draft.label.trim() === ""
  const blockOk = canInsertBlock()
  const title =
    current.name === "preview" && target
      ? nameOf(target)
      : current.name === "fill" && target
        ? labels.templateFill(nameOf(target))
        : current.name === "save"
          ? labels.templateSaveTitle
          : current.name === "edit"
            ? labels.templateEditTitle
            : mode === "pick"
              ? labels.templatesInsertTitle
              : labels.templatesTitle
  const backToList = () => go({ name: "list" })
  const back =
    current.name === "preview" || current.name === "edit" || current.name === "fill" || (current.name === "save" && current.fromList) ? (
      <button type="button" className={cn(SMALL, "-ml-2 h-8")} onClick={backToList}>
        <span aria-hidden="true">←</span>&nbsp;{labels.templatesBack}
      </button>
    ) : undefined

  const saving = busy?.op === "create" || busy?.op === "update"
  const footer =
    current.name === "save" || current.name === "edit" ? (
      <>
        <button type="button" className={BUTTON} onClick={current.name === "save" && !current.fromList ? close : backToList}>
          {labels.templateCancel}
        </button>
        <button type="submit" form={formId} className={PRIMARY} disabled={nameEmpty} aria-disabled={busy ? true : undefined} aria-busy={saving} aria-describedby={failed ? `${formId}-error` : undefined}>
          {current.name === "save" ? labels.templateSave : labels.templateUpdate}
        </button>
      </>
    ) : current.name === "fill" ? (
      <>
        <button type="button" className={BUTTON} onClick={backToList}>
          {labels.templateCancel}
        </button>
        <button type="submit" form={formId} className={PRIMARY}>
          {labels.templateInsert}
        </button>
      </>
    ) : current.name === "preview" && mode === "pick" && target ? (
      <button type="button" className={PRIMARY} disabled={hasLineBreak(target.body) && !blockOk} onClick={() => insert(target)}>
        {labels.templateInsert}
      </button>
    ) : undefined

  return (
    <DialogKeys>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close()
        }}
        onOpenChangeComplete={(done) => {
          if (!done) onClosed()
        }}
        title={title}
        size={current.name === "preview" ? "lg" : "md"}
        labels={{ close: labels.dialogClose }}
        headerStart={back}
        bodyRef={body}
        initialFocus={() => body.current?.querySelector<HTMLElement>("[data-autofocus]") ?? true}
        finalFocus={() => {
          returnFocus()
          return false
        }}
        footer={footer}
      >
        {current.name === "list" && (
          <ListView
            key="list"
            items={templates.items}
            status={templates.status ?? "ready"}
            onRetry={templates.onRetry}
            mode={mode}
            labels={labels}
            canCreate={canCreate && mode === "manage"}
            canUpdate={canUpdate}
            canRemove={canRemove}
            blockOk={blockOk}
            state={list}
            onState={setList}
            busy={busy}
            failed={failed}
            confirm={confirm}
            onConfirm={setConfirm}
            onFailed={setFailed}
            notice={notice}
            body={body}
            listRef={listRef}
            place={place}
            onPreview={(template, key) => go({ name: "preview", id: template.id }, key)}
            onInsert={insert}
            onEdit={startEdit}
            onCreate={startCreate}
            onRemove={removeTemplate}
          />
        )}
        {current.name === "preview" && target && <PreviewView template={target} labels={labels} viewLabels={viewLabels} renderMedia={renderMedia} />}
        {(current.name === "save" || current.name === "edit") && (
          <TemplateEditor
            formId={formId}
            draft={draft}
            nameCut={nameCut}
            onDraft={setDraft}
            labels={labels}
            readOnly={!!busy}
            failed={failed?.op === "create" || failed?.op === "update" ? failed : null}
            onSubmit={() => void submitDraft()}
          />
        )}
        {current.name === "fill" && <TemplateFieldForm formId={formId} names={current.names} values={current.values} onValues={(values) => setView({ ...current, values })} onConfirm={confirmFill} />}
      </Dialog>
    </DialogKeys>
  )
}

// ---- Save and edit --------------------------------------------------------------------------------------------------------

type TemplateEditorProps = {
  formId: string
  draft: MarkdownTemplateDraft
  /** The name of the template was longer than the field takes and is shortened (see `startEdit`). */
  nameCut: boolean
  onDraft: (draft: MarkdownTemplateDraft) => void
  labels: MarkdownTemplateLabels
  /** A write is running: the fields keep their text and take no more. */
  readOnly: boolean
  failed: Write | null
  onSubmit: () => void
}

/** Name and content of a template, the fields that the content makes, and the hint on how they work. The buttons are in the footer. */
function TemplateEditor({ formId, draft, nameCut, onDraft, labels, readOnly, failed, onSubmit }: TemplateEditorProps) {
  const [touched, setTouched] = useState(false)
  const nameId = useId()
  const hintId = useId()
  const messageId = useId()
  const cutId = useId()
  const bodyId = useId()
  const names = useMemo(() => templateFields(draft.body), [draft.body])
  const empty = draft.label.trim() === ""
  return (
    <form
      id={formId}
      className="flex flex-col gap-3"
      aria-busy={readOnly}
      onSubmit={(event) => {
        // A submit event goes up the React tree through the portal, so it would reach the `onSubmit` of a form around the editor.
        event.preventDefault()
        event.stopPropagation()
        setTouched(true)
        if (!empty && !readOnly) onSubmit()
      }}
    >
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor={nameId} className="font-medium">
          {labels.templateNameLabel}
        </label>
        <input
          id={nameId}
          data-autofocus=""
          type="text"
          value={draft.label}
          maxLength={MAX_LABEL}
          readOnly={readOnly}
          autoComplete="off"
          aria-required="true"
          aria-invalid={touched && empty ? "true" : undefined}
          aria-describedby={[hintId, empty && messageId, nameCut && cutId].filter(Boolean).join(" ")}
          onChange={(event) => onDraft({ ...draft, label: event.target.value })}
          onBlur={() => setTouched(true)}
          className={inputClass}
        />
        <p id={hintId} className="text-xs text-text-muted">
          {labels.templateNameHint}
        </p>
        {nameCut && (
          <p id={cutId} role="status" className="text-xs text-status-warning">
            {labels.templateNameCut(MAX_LABEL)}
          </p>
        )}
        {empty && (
          <p id={messageId} className={cn("text-xs", touched ? "text-status-danger" : "text-text-muted")}>
            {labels.templateNameRequired}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor={bodyId} className="font-medium">
          {labels.templateBodyLabel}
        </label>
        <textarea id={bodyId} value={draft.body} readOnly={readOnly} spellCheck={false} rows={6} onChange={(event) => onDraft({ ...draft, body: event.target.value })} className={TEXTAREA} />
      </div>
      <FieldNames names={names} labels={labels} />
      <p className="rounded-md bg-shell p-2 text-xs text-text-muted">{labels.templateFieldsHint}</p>
      {failed && (
        <p id={`${formId}-error`} role="alert" className={ERROR}>
          {labels.templateFailed(failed.op)}
        </p>
      )}
    </form>
  )
}

/** The names the form of an insert asks for, as chips; the names beyond what the form takes are counted. */
function FieldNames({ names, labels }: { names: readonly string[]; labels: MarkdownTemplateLabels }) {
  const shown = names.slice(0, MAX_TEMPLATE_FIELDS)
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {names.length === 0 ? (
        <span className="text-text-muted">{labels.templateFieldsNone}</span>
      ) : (
        <>
          <span className="text-text-muted">{labels.templateFieldsLabel}</span>
          <ul className="contents">
            {shown.map((name) => (
              <li key={name} className="rounded-full border border-border-strong px-2 py-0.5">
                {name}
              </li>
            ))}
          </ul>
          {names.length > shown.length && <span className="text-text-muted">{labels.templateFieldsMore(names.length - shown.length)}</span>}
        </>
      )}
    </div>
  )
}

// ---- Preview --------------------------------------------------------------------------------------------------------------

function PreviewView({ template, labels, viewLabels, renderMedia }: { template: MarkdownTemplate; labels: MarkdownTemplateLabels; viewLabels: MarkdownViewLabels; renderMedia?: MarkdownMediaRenderer }) {
  const names = useMemo(() => templateFields(template.body), [template.body])
  const cut = template.body.length > PREVIEW_BUDGET
  // The body is data of the host: the view draws it as Markdown with its own rules for links and media, never as markup of this page.
  const source = useMemo(() => (cut ? template.body.slice(0, PREVIEW_BUDGET) : template.body), [template.body, cut])
  return (
    <div data-autofocus="" tabIndex={-1} className="flex flex-col gap-3 outline-none">
      <FieldNames names={names} labels={labels} />
      <MarkdownView value={source} labels={viewLabels} renderMedia={renderMedia} />
      {cut && <p className="text-xs text-text-muted">{labels.templatePreviewCut}</p>}
    </div>
  )
}

// ---- List -----------------------------------------------------------------------------------------------------------------

type ListViewProps = {
  items: readonly MarkdownTemplate[]
  status: "ready" | "loading" | "error"
  onRetry?: () => void
  mode: ListMode
  labels: MarkdownTemplateLabels & MarkdownSlashLabels
  canCreate: boolean
  canUpdate: boolean
  canRemove: boolean
  blockOk: boolean
  state: { filter: string; shown: number }
  onState: (state: { filter: string; shown: number }) => void
  busy: Write | null
  failed: Write | null
  confirm: string | null
  onConfirm: (id: string | null) => void
  onFailed: (failed: Write | null) => void
  notice: string
  body: React.RefObject<HTMLDivElement | null>
  listRef: React.RefObject<HTMLDivElement | null>
  place: React.RefObject<{ scroll: number; key: string } | null>
  onPreview: (template: MarkdownTemplate, key: string) => void
  onInsert: (template: MarkdownTemplate, key: string) => void
  onEdit: (template: MarkdownTemplate, key: string) => void
  onCreate: (key: string) => void
  onRemove: (template: MarkdownTemplate) => void
}

function ListView({
  items,
  status,
  onRetry,
  mode,
  labels,
  canCreate,
  canUpdate,
  canRemove,
  blockOk,
  state,
  onState,
  busy,
  failed,
  confirm,
  onConfirm,
  onFailed,
  notice,
  body,
  listRef,
  place,
  onPreview,
  onInsert,
  onEdit,
  onCreate,
  onRemove,
}: ListViewProps) {
  const actions = useRef(new Map<string, HTMLElement>())
  const more = useRef<number | null>(null)
  // The row whose removal was cancelled: its delete button gets the focus back when the row is a row again.
  const cancelled = useRef<string | null>(null)
  const filtered = useMemo(() => filterTemplates(items, state.filter), [items, state.filter])
  const rows = filtered.slice(0, state.shown)
  const showFilter = items.length > TEMPLATE_FILTER_FROM || state.filter !== ""
  const listLabel = mode === "pick" ? labels.templatesInsertTitle : labels.templatesTitle
  const register = (key: string) => (element: HTMLElement | null) => {
    if (element) actions.current.set(key, element)
    else actions.current.delete(key)
  }

  // Back from another view: the scroll position and the control that opened it.
  useEffect(() => {
    const kept = place.current
    if (!kept) return
    place.current = null
    if (body.current) body.current.scrollTop = kept.scroll
    const control = actions.current.get(kept.key)
    if (control) control.focus()
    else listRef.current?.focus()
    // Once, when the list is drawn again.
  }, [])

  // A cancelled removal puts the focus back on the button that asked.
  useEffect(() => {
    if (confirm !== null || !cancelled.current) return
    actions.current.get(cancelled.current)?.focus()
    cancelled.current = null
  }, [confirm])

  // "Show more" draws the next rows: the focus goes to the first of them, because the button it was on is gone or moved.
  useEffect(() => {
    const index = more.current
    if (index === null) return
    more.current = null
    const row = filtered[index]
    if (row) actions.current.get(`${row.id}:${mode === "pick" ? "insert" : "preview"}`)?.focus()
  }, [state.shown, filtered, mode])

  const loadingEmpty = status === "loading" && items.length === 0

  return (
    <div className="flex flex-col gap-3" aria-busy={status === "loading" || !!busy}>
      <p role="status" className="sr-only">
        {notice}
      </p>
      {mode === "manage" && (labels.templatesScope || canCreate) && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-text-muted">{labels.templatesScope}</span>
          {canCreate && (
            <button type="button" ref={register("create")} data-autofocus={items.length === 0 && status === "ready" ? "" : undefined} className={PRIMARY} onClick={() => onCreate("create")}>
              {labels.templateCreate}
            </button>
          )}
        </div>
      )}
      {status === "error" && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-status-danger p-3 text-sm">
          <span className="text-status-danger">{labels.templatesError}</span>
          {onRetry && (
            <button type="button" data-autofocus="" className={BUTTON} onClick={onRetry}>
              {labels.templatesRetry}
            </button>
          )}
        </div>
      )}
      {showFilter && (
        <input
          type="search"
          data-autofocus=""
          value={state.filter}
          aria-label={labels.templatesFilter}
          placeholder={labels.templatesFilter}
          autoComplete="off"
          onChange={(event) => onState({ filter: event.target.value, shown: TEMPLATE_ROW_BUDGET })}
          className={inputClass}
        />
      )}
      <div ref={listRef} tabIndex={-1} aria-label={listLabel} role="group" className="flex flex-col gap-2 outline-none">
        {loadingEmpty && (
          <>
            <p role="status" className="text-sm text-text-muted">
              {labels.templatesLoading}
            </p>
            {[0, 1, 2].map((index) => (
              <div key={index} aria-hidden="true" className="h-14 animate-pulse rounded-md border border-border bg-inset motion-reduce:animate-none" />
            ))}
          </>
        )}
        {status === "ready" && items.length === 0 && <p className="text-sm text-text-muted">{labels.templatesEmpty}</p>}
        {items.length > 0 && rows.length === 0 && <p className="text-sm text-text-muted">{labels.templatesNoMatch}</p>}
        {rows.length > 0 && (
          <ul className="flex flex-col gap-2">
            {rows.map((template, index) => (
              <TemplateRow
                key={template.id}
                template={template}
                labels={labels}
                mode={mode}
                canUpdate={canUpdate}
                canRemove={canRemove}
                blockOk={blockOk}
                first={index === 0 && !showFilter}
                busy={busy}
                failed={failed}
                confirming={confirm === template.id}
                register={register}
                onAsk={onConfirm}
                onCancel={(row) => {
                  cancelled.current = `${row.id}:delete`
                  onFailed(null)
                  onConfirm(null)
                }}
                onPreview={onPreview}
                onInsert={onInsert}
                onEdit={onEdit}
                onRemove={onRemove}
              />
            ))}
          </ul>
        )}
        {filtered.length > rows.length && (
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              more.current = rows.length
              onState({ ...state, shown: state.shown + TEMPLATE_ROW_BUDGET })
            }}
          >
            {labels.templatesMore(filtered.length - rows.length)}
          </button>
        )}
      </div>
    </div>
  )
}

type TemplateRowProps = Pick<ListViewProps, "labels" | "mode" | "canUpdate" | "canRemove" | "blockOk" | "busy" | "failed" | "onPreview" | "onInsert" | "onEdit" | "onRemove"> & {
  template: MarkdownTemplate
  /** The first control of the list takes the focus when the dialog opens. */
  first: boolean
  confirming: boolean
  register: (key: string) => (element: HTMLElement | null) => void
  /** The delete button was pressed: the row asks before the removal. */
  onAsk: (id: string) => void
  /** The question was answered with "cancel". */
  onCancel: (template: MarkdownTemplate) => void
}

/** A template in the list: its name, the first line of its body, and the actions the mode and the adapter allow. */
function TemplateRow({ template, labels, mode, canUpdate, canRemove, blockOk, first, busy, failed, confirming, register, onAsk, onCancel, onPreview, onInsert, onEdit, onRemove }: TemplateRowProps) {
  const nameId = useId()
  const noteId = useId()
  const questionId = useId()
  const cancel = useRef<HTMLButtonElement>(null)
  const name = nameOf(template)
  const { line, block } = useMemo(() => ({ line: firstLine(template.body), block: hasLineBreak(template.body) }), [template.body])
  const writing = busy?.id === template.id && busy.op === "remove"
  const refused = failed?.op === "remove" && failed.id === template.id
  const key = (action: string) => `${template.id}:${action}`
  const noBlock = block && !blockOk

  useEffect(() => {
    if (confirming) cancel.current?.focus()
  }, [confirming])

  if (confirming) {
    return (
      <li>
        <div role="group" aria-labelledby={questionId} className="flex flex-col gap-2 rounded-md border border-status-danger p-3 text-sm">
          <p id={questionId}>{labels.templateRemoveQuestion(name)}</p>
          {refused && (
            <p role="alert" className={ERROR}>
              {labels.templateFailed("remove")}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" className={DANGER} aria-disabled={busy ? true : undefined} aria-busy={writing} onClick={() => onRemove(template)}>
              {labels.templateRemove}
            </button>
            <button
              type="button"
              ref={cancel}
              className={BUTTON}
              aria-disabled={busy ? true : undefined}
              onClick={() => {
                if (!busy) onCancel(template)
              }}
            >
              {labels.templateCancel}
            </button>
          </div>
        </div>
      </li>
    )
  }

  const action = (kind: string, text: string, onClick: () => void, extra?: { disabled?: boolean; autofocus?: boolean; describedby?: string }) => (
    <button
      type="button"
      ref={register(key(kind))}
      data-autofocus={extra?.autofocus ? "" : undefined}
      className={SMALL}
      disabled={!!busy || extra?.disabled}
      aria-describedby={extra?.describedby ?? nameId}
      onClick={onClick}
    >
      {text}
    </button>
  )

  return (
    <li className="flex items-center gap-3 rounded-md border border-border p-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span id={nameId} className="truncate text-sm font-medium" title={name}>
          {name}
        </span>
        {line && <span className="truncate text-xs text-text-muted">{line}</span>}
        {mode === "pick" && noBlock && (
          <span id={noteId} className="text-xs text-text-muted">
            {labels.templateNoBlock}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        {action("preview", labels.templatePreview, () => onPreview(template, key("preview")), { autofocus: first && mode === "manage" })}
        {mode === "pick" && action("insert", labels.templateInsert, () => onInsert(template, key("insert")), { disabled: noBlock, autofocus: first, describedby: noBlock ? `${nameId} ${noteId}` : nameId })}
        {mode === "manage" && canUpdate && action("edit", labels.templateEdit, () => onEdit(template, key("edit")))}
        {mode === "manage" && canRemove && action("delete", labels.templateDelete, () => onAsk(template.id))}
      </div>
    </li>
  )
}

export { MarkdownTemplateManager }
export type { MarkdownTemplateManagerProps }
