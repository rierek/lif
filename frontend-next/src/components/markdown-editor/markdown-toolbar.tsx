import { Menu } from "@base-ui/react/menu"
import { Popover } from "@base-ui/react/popover"
import { Toolbar } from "@base-ui/react/toolbar"
import type { EditorState } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"
import { useId, useMemo, useRef, useState } from "react"

import type { MarkdownProfile } from "@/components/markdown/markdown"

import { markdownCommandList, type MarkdownCommand, type MarkdownCommandId, type MarkdownMediaCommandLabels, type MarkdownToolbarLabels } from "./markdown-command-list"
import { insertLink, isLink, type StateCommand } from "./markdown-commands"

/** One entry of the Insert menu that is not a command of the text: it opens a dialog. */
type MarkdownToolbarTemplateEntry = { id: string; label: string; onSelect: () => void }

/** What the slot for more toolbar items gets: a way to run a command on the editor, and whether the editor is disabled. */
type MarkdownToolbarApi = {
  /** Runs a command on the editor at its selection, and tells whether it did something. */
  run: (command: StateCommand) => boolean
  /** The latest state of the editor, `null` before it is made. */
  state: EditorState | null
  disabled: boolean
}

type MarkdownToolbarProps = {
  view: React.RefObject<EditorView | null>
  /** The latest state of the editor: it decides which buttons are pressed and which are enabled. */
  state: EditorState | null
  labels: MarkdownToolbarLabels
  profile: MarkdownProfile
  disabled?: boolean
  /** The element the menus and the link panel are drawn in, so the focus never leaves the field for the page. */
  portal: React.RefObject<HTMLElement | null>
  /** More items for the end of the toolbar, before undo and redo. Use `MarkdownToolbarButton` for a button. */
  items?: (api: MarkdownToolbarApi) => React.ReactNode
  /**
   * Entries at the end of the Insert menu, after a separator: they open the template dialog. The editor decides which entries exist,
   * from the adapter `templates` and the selection.
   */
  templateEntries?: readonly MarkdownToolbarTemplateEntry[]
  /** The media of the field: a button with the number of media that opens the list, and "add media" in the insert menu. Absent without `media`. */
  media?: { count: number; labels: MarkdownMediaCommandLabels & { mediaButton: string } }
}

const focusRing = "outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"
const buttonClass = `inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0 text-sm text-text hover:bg-inset aria-pressed:bg-brand-soft aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset data-disabled:cursor-default data-disabled:opacity-60 data-popup-open:bg-inset ${focusRing}`
const popupClass = "z-50 min-w-40 rounded-md border border-border bg-popover p-1 text-sm text-text shadow-md outline-none"
const itemClass =
  "flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 outline-none select-none data-highlighted:bg-brand-soft data-disabled:opacity-60 aria-[current=true]:font-medium"
const inputClass =
  "h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-canvas px-2 text-sm text-text outline-none placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring aria-invalid:border-status-danger"
const textButtonClass = `h-8 shrink-0 cursor-pointer rounded-md border border-border-strong bg-transparent px-3 text-sm text-text hover:bg-inset ${focusRing}`

// 24-unit line icons. They carry no text: the name of a button is its label.
const ICONS: Record<string, string> = {
  bold: "M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z",
  italic: "M19 4h-9M14 20H5M15 4 9 20",
  strikethrough: "M16 4H9a3 3 0 0 0-2.8 4M14 12a4 4 0 0 1 0 8H6M4 12h16",
  highlight: "m9 11-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4",
  inlineCode: "m16 18 6-6-6-6M8 6l-6 6 6 6",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  heading: "M6 12h12M6 20V4M18 20V4",
  bulletList: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  numberedList: "M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1",
  taskList: "M13 5h8M13 12h8M13 19h8M3 17l2 2 4-4M3 7l2 2 4-4",
  quote: "M4 6h16M4 12h10M4 18h16M8 9v6",
  insert: "M12 5v14M5 12h14",
  numberHeadings: "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
  removeNumbers: "m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21M22 21H7M5 11l9 9",
  undo: "M3 7v6h6M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13",
  redo: "M21 7v6h-6M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7",
  media: "M3 5h18v14H3zM3 15l5-5 4 4 3-3 6 6M15.5 8.5h.01",
}

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  )
}

type MarkdownToolbarButtonProps = {
  /** The name of the button, from the labels of the host. */
  label: string
  pressed?: boolean
  onClick: () => void
  /** The icon, as the children. It is hidden from assistive technology: the label names the button. */
  children: React.ReactNode
} & Omit<Toolbar.Button.Props, "onClick" | "children">

/** A button of the toolbar. The editor keeps its selection and focus while the mouse presses it. */
function MarkdownToolbarButton({ label, pressed, onClick, children, ...rest }: MarkdownToolbarButtonProps) {
  return (
    <Toolbar.Button aria-label={label} title={label} aria-pressed={pressed} onMouseDown={(event) => event.preventDefault()} onClick={onClick} className={buttonClass} {...rest}>
      <span aria-hidden="true" className="flex items-center justify-center">
        {children}
      </span>
    </Toolbar.Button>
  )
}

const separator = <Toolbar.Separator className="mx-1 w-px self-stretch bg-border" />

/**
 * The toolbar of the editor: marks, headings, lists, a link panel, the blocks to insert, the numbers of the headings, undo and redo.
 * The profile `basic` shows the inline commands and the link. The commands come from `markdownCommandList`; the toolbar only draws them.
 */
function MarkdownToolbar({ view, state, labels, profile, disabled = false, portal, items, media, templateEntries }: MarkdownToolbarProps) {
  const mediaLabels = media?.labels
  const commands = useMemo(() => new Map(markdownCommandList(labels, mediaLabels).map((command) => [command.id, command])), [labels, mediaLabels])
  const command = (id: MarkdownCommandId) => commands.get(id)!
  const block = profile === "document"
  // CodeMirror puts the focus in itself: its own focus call writes the selection it holds into the page, while a plain `focus()` of the
  // element lets the page tell it a selection (the start of the text) and the caret jumps. `false` keeps Base UI from moving it again.
  const finalFocus = () => {
    view.current?.focus()
    return false as const
  }
  // An entry of the Insert menu that opens a dialog: the dialog owns the focus, and its own close puts it back into the text.
  const handoff = useRef(false)
  const insertFinalFocus = () => {
    if (!handoff.current) return finalFocus()
    handoff.current = false
    return false as const
  }

  // A disabled editor runs nothing, also for an item of the host that does not look at `disabled` or `readOnly`.
  const run = (target: StateCommand): boolean => {
    const instance = view.current
    return instance && !disabled ? target(instance) : false
  }
  const enabled = (item: MarkdownCommand) => !disabled && (item.enabled ? !!state && item.enabled(state) : true)
  const active = (item: MarkdownCommand) => (item.active && state ? item.active(state) : false)

  const button = (id: MarkdownCommandId) => {
    const item = command(id)
    return (
      <MarkdownToolbarButton key={id} label={item.label} pressed={item.active ? active(item) : undefined} disabled={!enabled(item)} onClick={() => run(item.run)}>
        <Icon name={id} />
      </MarkdownToolbarButton>
    )
  }

  const menuItem = (id: MarkdownCommandId) => {
    const item = command(id)
    return (
      <Menu.Item key={id} className={itemClass} aria-current={item.active && active(item) ? "true" : undefined} disabled={!enabled(item)} onClick={() => run(item.run)}>
        {item.label}
      </Menu.Item>
    )
  }

  const headings = ["heading1", "heading2", "heading3", "heading4"] as const
  const headingActive = headings.some((id) => active(command(id)))

  return (
    <Toolbar.Root aria-label={labels.toolbar} disabled={disabled} className="flex flex-wrap items-center gap-0.5 border-b border-border p-1">
      {(["bold", "italic", "strikethrough", "highlight", "inlineCode"] as const).map(button)}
      <LinkPanel state={state} labels={labels} disabled={disabled} portal={portal} run={run} finalFocus={finalFocus} />
      {block && (
        <>
          {separator}
          <Menu.Root modal={false}>
            <Menu.Trigger disabled={disabled} render={<Toolbar.Button aria-label={labels.heading} title={labels.heading} aria-pressed={headingActive} className={buttonClass} />}>
              <span aria-hidden="true" className="flex items-center justify-center">
                <Icon name="heading" />
              </span>
            </Menu.Trigger>
            <Menu.Portal container={portal}>
              <Menu.Positioner sideOffset={4} className="z-50">
                <Menu.Popup className={popupClass} finalFocus={finalFocus}>
                  {headings.map(menuItem)}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
          {(["bulletList", "numberedList", "taskList", "quote"] as const).map(button)}
          {separator}
          <Menu.Root modal={false}>
            <Menu.Trigger disabled={disabled} render={<Toolbar.Button aria-label={labels.insert} title={labels.insert} className={buttonClass} />}>
              <span aria-hidden="true" className="flex items-center justify-center">
                <Icon name="insert" />
              </span>
            </Menu.Trigger>
            <Menu.Portal container={portal}>
              <Menu.Positioner sideOffset={4} className="z-50">
                <Menu.Popup className={popupClass} finalFocus={insertFinalFocus}>
                  {(["calloutInfo", "calloutNote", "calloutWarning", "calloutTip"] as const).map(menuItem)}
                  <Menu.Separator className="my-1 h-px bg-border" />
                  {(["table", "formatTable", "toc", "mermaid", "codeBlock", "rule"] as const).map(menuItem)}
                  {media && menuItem("addMedia")}
                  {templateEntries && templateEntries.length > 0 && (
                    <>
                      <Menu.Separator className="my-1 h-px bg-border" />
                      {templateEntries.map((entry) => (
                        <Menu.Item
                          key={entry.id}
                          className={itemClass}
                          onClick={() => {
                            // The entry opens a dialog that takes the focus itself: the menu must not move it back into the text meanwhile.
                            handoff.current = true
                            entry.onSelect()
                          }}
                        >
                          {entry.label}
                        </Menu.Item>
                      ))}
                    </>
                  )}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
          {(["numberHeadings", "removeNumbers"] as const).map(button)}
        </>
      )}
      {media && (
        <>
          {separator}
          {/* The visible count is part of the name ("Media 3"), so the name is the content and not an aria-label. */}
          <Toolbar.Button
            title={media.labels.mediaButton}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(command("mediaList").run)}
            className={`${buttonClass} w-auto gap-1 px-1.5`}
          >
            <Icon name="media" />
            <span className="sr-only">{media.labels.mediaButton} </span>
            <span className="text-xs tabular-nums">{media.count}</span>
          </Toolbar.Button>
        </>
      )}
      {items && (
        <>
          {separator}
          {items({ run, state, disabled })}
        </>
      )}
      {separator}
      {(["undo", "redo"] as const).map(button)}
    </Toolbar.Root>
  )
}

type LinkPanelProps = Pick<MarkdownToolbarProps, "state" | "labels" | "portal"> & {
  disabled: boolean
  run: (command: StateCommand) => boolean
  finalFocus: () => false
}

/** The button of the link and its panel: a field for the address, which the allow-list checks before the link is written. */
function LinkPanel({ state, labels, disabled, portal, run, finalFocus }: LinkPanelProps) {
  const [open, setOpen] = useState(false)
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger disabled={disabled} render={<Toolbar.Button aria-label={labels.link} title={labels.link} aria-pressed={state ? isLink(state) : undefined} className={buttonClass} />}>
        <span aria-hidden="true" className="flex items-center justify-center">
          <Icon name="link" />
        </span>
      </Popover.Trigger>
      <Popover.Portal container={portal}>
        <Popover.Positioner sideOffset={4} className="z-50">
          <Popover.Popup
            aria-label={labels.link}
            finalFocus={finalFocus}
            // The arrow keys of the field are the field's: the toolbar must not read them as a move to the next button.
            onKeyDown={(event) => event.stopPropagation()}
            className="flex w-80 max-w-[calc(100vw-2rem)] flex-col rounded-md border border-border bg-popover p-2 text-sm text-text shadow-md outline-none"
          >
            <LinkForm labels={labels} run={run} onDone={() => setOpen(false)} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function LinkForm({ labels, run, onDone }: { labels: MarkdownToolbarLabels; run: LinkPanelProps["run"]; onDone: () => void }) {
  const [address, setAddress] = useState("")
  const [refused, setRefused] = useState(false)
  const messageId = useId()
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        // A submit event goes up the React tree, and the panel is drawn in a portal inside the field, so it would reach the `onSubmit`
        // of a form around the field. The panel is a form of its own, never a part of the form of the host.
        event.preventDefault()
        event.stopPropagation()
        if (run(insertLink(address))) onDone()
        else setRefused(true)
      }}
    >
      <div className="flex gap-2">
        <input
          type="text"
          value={address}
          onChange={(event) => {
            setAddress(event.target.value)
            setRefused(false)
          }}
          aria-label={labels.linkUrl}
          aria-invalid={refused || undefined}
          aria-describedby={refused ? messageId : undefined}
          autoComplete="off"
          spellCheck={false}
          className={inputClass}
        />
        <button type="submit" className={textButtonClass}>
          {labels.applyLink}
        </button>
      </div>
      {refused && (
        <p id={messageId} role="alert" className="text-status-danger">
          {labels.linkInvalid}
        </p>
      )}
    </form>
  )
}

export { inputClass, MarkdownToolbar, MarkdownToolbarButton, textButtonClass }
export type { MarkdownToolbarApi, MarkdownToolbarProps, MarkdownToolbarTemplateEntry }
