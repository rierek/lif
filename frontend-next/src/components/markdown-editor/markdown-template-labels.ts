import { withLabelDefaults } from "@/components/media/media"

import type { MarkdownTemplateOp } from "./markdown-templates"

/**
 * The texts of the template dialog and of its entries in the Insert menu. They are texts of the host, in its language; the editor
 * takes them as `labels.templateManager`, a partial object over the English defaults, so a host without templates passes nothing.
 */
export type MarkdownTemplateLabels = {
  /** The entries of the Insert menu: pick a template, save the selection as one, open the list to manage them. */
  templateMenuInsert: string
  templateMenuSave: string
  templateMenuManage: string
  /** The titles of the views: the list to pick from, the list to manage, "save" and "edit". */
  templatesInsertTitle: string
  templatesTitle: string
  templateSaveTitle: string
  templateEditTitle: string
  /** A line in the header of the list to manage, for example "Templates apply to this field, also in other entries". Empty: none. */
  templatesScope: string
  /** The back control in the header of a view that came from the list. */
  templatesBack: string
  templateNameLabel: string
  /** The hint under the name field. */
  templateNameHint: string
  /** The message at the name field while it is empty. */
  templateNameRequired: string
  /** The notice at the name field of "edit" when the saved name is longer than the field takes (`max`): it is shortened here, and saving keeps the short one. */
  templateNameCut: (max: number) => string
  templateBodyLabel: string
  /** The line in front of the names of the fields, the line when there are none, and the line for the names the form does not ask for. */
  templateFieldsLabel: string
  templateFieldsNone: string
  templateFieldsMore: (count: number) => string
  /** The hint that every `{{name}}` becomes a text field on insert, and which names are prefilled. */
  templateFieldsHint: string
  /** The button that saves a new template, the button that saves a change, and the button that opens an empty "save" view. */
  templateSave: string
  templateUpdate: string
  templateCreate: string
  /** The message at the place of a write that the host refused. Create and update keep the input; remove keeps the template. */
  templateFailed: (op: MarkdownTemplateOp) => string
  templatesLoading: string
  templatesError: string
  templatesRetry: string
  templatesEmpty: string
  /** The accessible name of the filter field of a long list, and the line for a filter that matches nothing. */
  templatesFilter: string
  templatesNoMatch: string
  /** The button that draws more rows; `count` is how many are still out of sight. */
  templatesMore: (count: number) => string
  templatePreview: string
  templateEdit: string
  templateDelete: string
  /** The question in the row that asks before a removal. It names the template and says that there is no undo. */
  templateRemoveQuestion: (name: string) => string
  templateRemove: string
  /** The message that a removal is done, read out by a screen reader. */
  templateRemoved: (name: string) => string
  /** The line in the preview of a body that is cut. */
  templatePreviewCut: string
  /** The line at a template that cannot be inserted here: it has several lines, and the caret is in a table, a code block or front matter. */
  templateNoBlock: string
}

const DEFAULT_LABELS: MarkdownTemplateLabels = {
  templateMenuInsert: "Insert template …",
  templateMenuSave: "Save as template …",
  templateMenuManage: "Manage templates …",
  templatesInsertTitle: "Insert a template",
  templatesTitle: "Templates",
  templateSaveTitle: "Save template",
  templateEditTitle: "Edit template",
  templatesScope: "Templates apply to this field, also in other entries.",
  templatesBack: "Back to the list",
  templateNameLabel: "Name",
  templateNameHint: "This is how it appears in the slash list.",
  templateNameRequired: "Enter a name.",
  templateNameCut: (max) => `The saved name is longer than ${max} characters. It is shortened here; saving keeps the short name.`,
  templateBodyLabel: "Content",
  templateFieldsLabel: "Fields on insert:",
  templateFieldsNone: "No fields: the template is inserted as it is.",
  templateFieldsMore: (count) => `and ${count} more that stay as written`,
  templateFieldsHint: "Every {{name}} becomes a text field on insert. {{date}} is prefilled with today, {{selection}} with the selected text.",
  templateSave: "Save template",
  templateUpdate: "Save changes",
  templateCreate: "Create template",
  templateFailed: (op) => (op === "create" ? "The template was not saved. Your input is kept." : op === "update" ? "The change was not saved. Your input is kept." : "The template was not removed."),
  templatesLoading: "Loading templates",
  templatesError: "The templates could not be loaded.",
  templatesRetry: "Try again",
  templatesEmpty: "No templates in this field yet.",
  templatesFilter: "Filter templates",
  templatesNoMatch: "No template matches.",
  templatesMore: (count) => `Show ${count} more`,
  templatePreview: "Preview",
  templateEdit: "Edit",
  templateDelete: "Delete",
  templateRemoveQuestion: (name) => `Remove the template "${name}"? This cannot be undone.`,
  templateRemove: "Remove",
  templateRemoved: (name) => `Template "${name}" removed.`,
  templatePreviewCut: "The preview shows the start of a long template.",
  templateNoBlock: "Several lines do not fit here.",
}

/** The texts of the host over the English defaults. */
export const withTemplateDefaults = (labels?: Partial<MarkdownTemplateLabels>): MarkdownTemplateLabels => withLabelDefaults(DEFAULT_LABELS, labels)
