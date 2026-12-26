import { useId, useRef, useState } from "react"

import { Dialog } from "@/components/dialog/dialog"

import { DialogKeys } from "./markdown-dialog-kit"
import type { MarkdownSlashLabels, TemplatePick } from "./markdown-slash"
import { cutText, fillTemplate, LIST_LABEL_BUDGET, MAX_TEMPLATE_FIELDS, templateDefaults, templateFields } from "./markdown-templates"
import { inputClass, textButtonClass } from "./markdown-toolbar"

type MarkdownTemplateFormProps = {
  pick: TemplatePick
  labels: MarkdownSlashLabels
  /** The text of the template with the values in; the editor writes it in place of the `/query`. */
  onConfirm: (text: string) => void
  /** The form is gone (closed, cancelled or confirmed), after its exit. */
  onClosed: () => void
  /** Where the focus goes when the form closes: back into the text. */
  returnFocus: () => void
}

type TemplateFieldFormProps = {
  /** The `id` of the form, for a submit button outside it (the footer of a dialog). */
  formId: string
  names: readonly string[]
  values: ReadonlyMap<string, string>
  onValues: (values: Map<string, string>) => void
  /** Enter in a field, or the submit button. */
  onConfirm: () => void
  /** The ref of the first field. The first field also carries `data-autofocus`. */
  first?: React.Ref<HTMLInputElement>
}

/**
 * One single-line text field per name, in order, in a form of its own. Enter confirms; the other keys are left to the dialog around it (see `DialogKeys`). It is
 * the form of the slash list and the view "fill" of the template dialog.
 */
function TemplateFieldForm({ formId, names, values, onValues, onConfirm, first }: TemplateFieldFormProps) {
  return (
    <form
      id={formId}
      className="flex flex-col gap-3"
      onKeyDown={(event) => {
        // Enter in a field inserts. The button of the footer is not inside the form, so the browser's own submit is not relied on.
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault()
          onConfirm()
        }
      }}
      onSubmit={(event) => {
        // A submit event goes up the React tree through the portal, so it would reach the `onSubmit` of a form around the editor.
        event.preventDefault()
        event.stopPropagation()
        onConfirm()
      }}
    >
      {names.map((name, index) => (
        <label key={name} className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{name}</span>
          <input
            ref={index === 0 ? first : undefined}
            data-autofocus={index === 0 ? "" : undefined}
            type="text"
            value={values.get(name) ?? ""}
            onChange={(event) => onValues(new Map(values).set(name, event.target.value))}
            autoComplete="off"
            className={inputClass}
          />
        </label>
      ))}
    </form>
  )
}

/**
 * The small form of a template with fields: one single-line text field per name in `{{name}}`, in order of first occurrence. It is one
 * `Dialog` and never opens another. Enter inserts, Escape closes without a change to the text, and a field may stay empty.
 */
function MarkdownTemplateForm({ pick, labels, onConfirm, onClosed, returnFocus }: MarkdownTemplateFormProps) {
  const [open, setOpen] = useState(true)
  const [names] = useState(() => templateFields(pick.template.body).slice(0, MAX_TEMPLATE_FIELDS))
  const [values, setValues] = useState(() => templateDefaults(names, pick.selection))
  const first = useRef<HTMLInputElement>(null)
  const formId = useId()
  const confirmed = useRef(false)
  const confirm = () => {
    if (confirmed.current) return
    confirmed.current = true
    onConfirm(fillTemplate(pick.template.body, values))
    setOpen(false)
  }
  return (
    <DialogKeys>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(done) => {
          if (!done) onClosed()
        }}
        title={labels.templateFill(cutText(pick.template.label, LIST_LABEL_BUDGET))}
        size="sm"
        labels={{ close: labels.dialogClose }}
        initialFocus={first}
        finalFocus={() => {
          returnFocus()
          return false
        }}
        footer={
          <>
            <button type="button" className={textButtonClass} onClick={() => setOpen(false)}>
              {labels.templateCancel}
            </button>
            <button type="submit" form={formId} className={textButtonClass}>
              {labels.templateInsert}
            </button>
          </>
        }
      >
        <TemplateFieldForm formId={formId} names={names} values={values} onValues={setValues} onConfirm={confirm} first={first} />
      </Dialog>
    </DialogKeys>
  )
}

export { MarkdownTemplateForm, TemplateFieldForm }
export type { MarkdownTemplateFormProps, TemplateFieldFormProps }
