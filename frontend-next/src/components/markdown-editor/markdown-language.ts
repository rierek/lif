import { commonmarkLanguage } from "@codemirror/lang-markdown"
import { Language, languageDataProp } from "@codemirror/language"
import { Parser, Tree, type Input, type NodeType, type PartialParse, type TreeFragment } from "@lezer/common"
import type { MarkdownParser } from "@lezer/markdown"

import { obsidianParser, type MarkdownProfile } from "@/components/markdown/markdown"

/**
 * Lezer builds a tree by recursion, so a source nested tens of thousands of levels deep overflows the stack inside the parse. In a view
 * that is a source shown as text; in an editor it would throw out of the transaction that holds the text. This parse ends with a
 * document that has no children instead: the text stays editable, as written, and the next edit parses again.
 */
class GuardedParser extends Parser {
  /** The node type of the top node. `types[0]` is the none type; a normal parse starts with this one, which carries the language data. */
  private readonly document: NodeType

  constructor(private readonly parser: MarkdownParser) {
    super()
    this.document = parser.nodeSet.types.find((type) => type.name === "Document")!
  }

  createParse(input: Input, fragments: readonly TreeFragment[], ranges: readonly { from: number; to: number }[]): PartialParse {
    const parse = this.parser.startParse(input, fragments, ranges)
    return {
      advance: () => {
        try {
          return parse.advance()
        } catch (error) {
          if (error instanceof RangeError) return new Tree(this.document, [], [], input.length)
          throw error
        }
      },
      get parsedPos() {
        return parse.parsedPos
      },
      get stoppedAt() {
        return parse.stoppedAt
      },
      stopAt: (pos) => parse.stopAt(pos),
    }
  }
}

const languages: Partial<Record<MarkdownProfile, Language>> = {}

/**
 * The language of the editor, the way `markdown()` builds it but without the HTML and code languages it pulls in. `markdownKeymap` and
 * the comment commands test `markdownLanguage.isActiveAt`: it compares the language data of the top node of the tree with the shared
 * data. The `Language` constructor does not set it, so the parser carries it as `markdown()` does (`languageDataProp` on `Document`).
 */
export const markdownLanguage = (profile: MarkdownProfile): Language =>
  (languages[profile] ??= new Language(
    commonmarkLanguage.data,
    new GuardedParser(obsidianParser(profile).configure({ props: [languageDataProp.add({ Document: commonmarkLanguage.data })] })),
    [],
    "markdown",
  ))
