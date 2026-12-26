import { withLabelDefaults, type MediaKind } from "@/components/media/media"

/** Every text of the media dialog, its commands and the actions at a medium in the text. Texts with a count or a name are functions. */
export type MarkdownMediaLabels = {
  /** The name of the toolbar button that opens the list. The button shows the number of media after it, so its name reads `Media 3`. */
  mediaButton: string
  /** The command, the insert menu entry and the button that open the view "add". */
  addMedia: string
  /** The command that opens the view "list". */
  mediaList: string
  /** The title of the dialog in the view "list". */
  dialogTitle: string
  addTitle: string
  replaceTitle: string
  /** The button that returns from the views "preview", "add" and "replace" to the list. */
  back: string
  close: string
  /** The drop zone of the views "add" and "replace". */
  dropZone: string
  chooseFile: string
  /** `File 2 of 3` while several files run one after the other. */
  fileCounter: (index: number, total: number) => string
  titleField: string
  altField: string
  /** Shown under an empty alt text of an image or a video. */
  altHint: string
  captionField: string
  display: string
  inline: string
  link: string
  upload: string
  /** Started from the list: upload without inserting, back to the list. */
  uploadOnly: string
  cancel: string
  /** The accessible name of the progress bar. */
  progress: string
  refusedType: (name: string) => string
  refusedSize: (name: string, maxSize: string) => string
  uploadError: string
  /** The adapter returned an address that is not allowed (`data:`, a script): nothing is inserted. */
  refusedUrl: string
  /** A block cannot be written at the caret (code block, front matter, table row). */
  insertRefused: string
  filter: string
  filterAll: string
  filterUnused: string
  loading: string
  loadError: string
  retry: string
  empty: string
  emptyFiltered: string
  resetFilter: string
  /** The use count of a row, for example `2 references`; 0 shows `notUsed`. */
  uses: (count: number) => string
  notUsed: string
  /** A reference in the text without an entry in the media of the field. */
  unknown: string
  noAlt: string
  noCaption: string
  /** Shown after the first rows of a very long list. */
  shownOf: (shown: number, total: number) => string
  showMore: string
  preview: string
  insertInline: string
  insertLink: string
  download: string
  edit: string
  replace: string
  delete: string
  save: string
  /** In the inline edit: `2 references in the text are adjusted`. */
  adjusted: (count: number) => string
  /** The confirmation of a removal, with the title and the number of references; it says when the file goes. */
  removeQuestion: (title: string, count: number) => string
  /** The confirmation of "delete unused", with the titles. */
  removeUnusedQuestion: (titles: readonly string[]) => string
  remove: string
  deleteUnused: string
  /** After an edit: the caption could not be written into the text without changing other text there; the medium has it. */
  captionRefused: string
  /** A failed edit, replace or removal at a row: the text is unchanged. */
  rowError: string
  currentFile: string
  /** The view "replace": `2 references in the text point to the new file afterwards; title, alt text and caption stay.` */
  replaceHint: (count: number) => string
  /** The view "replace" refuses a file of another kind. */
  replaceKind: (kind: string) => string
  kind: Record<MediaKind, string>
  size: (bytes: number) => string
}

const UNITS = ["B", "KB", "MB", "GB"]
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

const DEFAULT_LABELS: MarkdownMediaLabels = {
  mediaButton: "Media",
  addMedia: "Add media",
  mediaList: "Media of this field",
  dialogTitle: "Media of this field",
  addTitle: "Add media",
  replaceTitle: "Replace file",
  back: "Back to the list",
  close: "Close",
  dropZone: "Drop a file here",
  chooseFile: "Choose file",
  fileCounter: (index, total) => `File ${index} of ${total}`,
  titleField: "Title",
  altField: "Alt text",
  altHint: "Without alt text a screen reader announces only the file name.",
  captionField: "Caption",
  display: "Display",
  inline: "Inline",
  link: "Link",
  upload: "Upload and insert",
  uploadOnly: "Upload only",
  cancel: "Cancel",
  progress: "Upload progress",
  refusedType: (name) => `"${name}" is skipped: this field takes no file of this kind.`,
  refusedSize: (name, maxSize) => `"${name}" is skipped: it is larger than ${maxSize}.`,
  uploadError: "The upload failed. Your entries are kept.",
  refusedUrl: "The address of the uploaded file is not allowed. Nothing was inserted.",
  insertRefused: "The medium cannot be inserted here. Move the caret out of the code block, front matter or table row.",
  filter: "Filter",
  filterAll: "All",
  filterUnused: "Not used",
  loading: "Loading media…",
  loadError: "The media could not be loaded.",
  retry: "Retry",
  empty: "No media in this field yet",
  emptyFiltered: "No unused media",
  resetFilter: "Reset filter",
  uses: (count) => plural(count, "reference", "references"),
  notUsed: "not used",
  unknown: "unknown",
  noAlt: "No alt text",
  noCaption: "No caption",
  shownOf: (shown, total) => `${shown} of ${total} shown`,
  showMore: "Show more",
  preview: "Preview",
  insertInline: "Insert inline",
  insertLink: "Insert as link",
  download: "Download",
  edit: "Edit",
  replace: "Replace",
  delete: "Delete",
  save: "Save",
  adjusted: (count) => `${plural(count, "reference", "references")} in the text ${count === 1 ? "is" : "are"} adjusted.`,
  removeQuestion: (title, count) =>
    `Remove '${title}' from this field? ${plural(count, "reference", "references")} in the text ${count === 1 ? "is" : "are"} removed (inside a link to another address, an image leaves its text). The project deletes the file once no saved version uses it.`,
  removeUnusedQuestion: (titles) => `Remove ${plural(titles.length, "unused medium", "unused media")} from this field: ${titles.join(", ")}? The project deletes each file once no saved version uses it.`,
  remove: "Remove",
  deleteUnused: "Delete unused",
  rowError: "That did not work. The text is unchanged.",
  captionRefused: "Saved. The caption was not written into the text: it would change other text around the references. Edit the text there and try again.",
  currentFile: "Current file",
  replaceHint: (count) => `${plural(count, "reference", "references")} in the text point to the new file afterwards; title, alt text and caption stay.`,
  replaceKind: (kind) => `Choose a file of the kind ${kind}.`,
  kind: { image: "Image", video: "Video", pdf: "PDF" },
  size: (bytes) => {
    const power = Math.min(UNITS.length - 1, Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)))
    const value = bytes / 1024 ** power
    return `${power === 0 ? value : value.toFixed(1)} ${UNITS[power]}`
  },
}

/** The texts of the host over the English defaults. */
export const withMediaDefaults = (labels?: Partial<MarkdownMediaLabels>): MarkdownMediaLabels => withLabelDefaults(DEFAULT_LABELS, labels)
