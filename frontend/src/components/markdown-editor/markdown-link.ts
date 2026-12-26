import { pickedCompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete"
import type { EditorState } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"

import { treeOf } from "./markdown-commands"

/** An entry of the link list: `insert` is the text a pick writes in place of `[[query`. */
export type MarkdownLinkOption = { label: string; detail?: string; insert: string }

type LinkOptions = readonly MarkdownLinkOption[]

/** The host's search behind the link list, at once or later. No option and a rejected promise show no list. */
export type MarkdownLinkSource = { search(query: string): LinkOptions | Promise<LinkOptions> }

/** The longest query. More text after `[[` is prose, not a search. */
const MAX_QUERY = 40

/** The nodes no list opens in: code, front matter, an address, raw HTML and comments. */
const LITERAL = new Set(["FencedCode", "CodeBlock", "InlineCode", "FrontMatter", "URL", "Autolink", "HTMLBlock", "HTMLTag", "CommentBlock", "Comment"])

export function inLiteralText(state: EditorState, pos: number): boolean {
  const tree = treeOf(state)
  for (const side of [-1, 1] as const) {
    for (let node: SyntaxNode | null = tree.resolveInner(pos, side); node; node = node.parent) if (LITERAL.has(node.name)) return true
  }
  return false
}

/** The `[[query` the position stands behind, on its line, as the start of the query and the query, or `null`. */
export function linkAt(state: EditorState, pos: number): { from: number; query: string } | null {
  const windowFrom = Math.max(state.doc.lineAt(pos).from, pos - MAX_QUERY - 2)
  const text = state.sliceDoc(windowFrom, pos)
  const open = text.lastIndexOf("[[")
  const query = text.slice(open + 2)
  if (open < 0 || query.includes("]")) return null
  return { from: windowFrom + open + 2, query }
}

/** The `[[query` the caret of the state stands in, where the link list may open: not in literal text, a selection or a read-only editor. */
export function linkQueryAt(state: EditorState): { from: number; query: string } | null {
  const caret = state.selection.main
  if (state.readOnly || !caret.empty) return null
  const found = linkAt(state, caret.head)
  // Between the two brackets: the position is inside the node that holds the `[[`, if one does.
  return found && !inLiteralText(state, found.from - 1) ? found : null
}

/** Replaces `[[`, the query and a `]]` that directly follows with `text`, and puts the caret behind it. */
function insertLink(view: EditorView, text: string, completion: Completion, from: number, to: number): void {
  if (view.state.readOnly || view.state.sliceDoc(from - 2, from) !== "[[") return
  const end = view.state.sliceDoc(to, to + 2) === "]]" ? to + 2 : to
  view.dispatch({
    changes: { from: from - 2, to: end, insert: text },
    selection: { anchor: from - 2 + view.state.toText(text).length },
    scrollIntoView: true,
    userEvent: "input.complete",
    annotations: pickedCompletion.of(completion),
  })
}

function result(options: LinkOptions, from: number): CompletionResult | null {
  if (!options.length) return null
  return {
    from,
    // The order is the host's: the library neither filters nor sorts.
    filter: false,
    options: options.map(({ label, detail, insert }) => ({ label, detail, apply: (view: EditorView, completion: Completion, start: number, to: number) => insertLink(view, insert, completion, start, to) })),
  }
}

/** The completion source of the link list. `source` is a ref: a new adapter object rebuilds nothing. */
export function linkCompletions(source: { readonly current: { links?: MarkdownLinkSource } }) {
  // The later answer an update of a list got: the library asks for the same text again, and the host is searched once.
  let held: { from: number; query: string; answer: Promise<CompletionResult | null> } | null = null
  // Ends the wait for the running search without a list.
  let drop: (() => void) | null = null
  const awaited = (options: Promise<LinkOptions>, from: number) =>
    new Promise<CompletionResult | null>((resolve) => {
      drop = () => resolve(null)
      options.then(
        (later) => resolve(result(later, from)),
        () => resolve(null),
      )
    })
  const complete = ({ state }: Pick<CompletionContext, "state">): CompletionResult | null | Promise<CompletionResult | null> => {
    const { links } = source.current
    const found = links && linkQueryAt(state)
    const kept = held
    held = null
    if (!found) return null
    if (kept && kept.from === found.from && kept.query === found.query) return kept.answer
    let options: LinkOptions | Promise<LinkOptions>
    try {
      options = links.search(found.query)
    } catch {
      return null
    }
    if ("then" in options) return awaited(options, found.from)
    const now = result(options, found.from)
    // A search that answers at once builds the list again on every key, without the delay of a new query.
    return (
      now && {
        ...now,
        update: (_current, _from, _to, next) => {
          const again = complete(next)
          if (!again || !("then" in again)) return again
          const later = linkQueryAt(next.state)!
          held = { from: later.from, query: later.query, answer: again }
          return null
        },
      }
    )
  }
  /**
   * Called with every state of the editor. The library asks a source again only after its last answer, and the link list shares its
   * source with the slash list: once the caret left the link query, a search that still runs, or never ends, is not waited for.
   */
  const leave = (state: EditorState) => {
    if (!drop || linkQueryAt(state)) return
    drop()
    drop = null
  }
  return Object.assign(complete, { leave })
}
