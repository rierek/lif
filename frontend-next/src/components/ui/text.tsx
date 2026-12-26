import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import type { CSSProperties } from 'react';

// Each role is a font size with its line height and weight (the `--text-<role>` tokens of lif-theme.css), a family
// and a colour. The classes are joined, not merged: tailwind-merge does not know the role sizes and would drop them.
const ROLE = {
  heading: 'text-heading',
  title: 'text-title',
  body: 'text-body',
  description: 'text-description',
  label: 'text-label',
  meta: 'text-meta',
  id: 'text-id font-mono whitespace-nowrap',
  code: 'text-code font-mono'
} as const;
const COLOUR: Record<keyof typeof ROLE, string> = {
  heading: 'text-text',
  title: 'text-text',
  body: 'text-text',
  description: 'text-text-muted',
  label: 'text-text',
  meta: 'text-text-muted',
  id: 'text-text-faint',
  code: 'text-text'
};
const TONE = { dim: 'text-text-dim', danger: 'text-status-danger', brand: 'text-brand-mark' } as const;

type TextProps = Omit<useRender.ComponentProps<'span'>, 'className'> & {
  /** The text role: size, weight, family and colour. */
  variant: keyof typeof ROLE;
  /** Overrides the colour of the role: `dim` for done or context rows, `danger` for an error, `brand` for the word mark (`--brand-mark`). */
  tone?: keyof typeof TONE;
  /** The text fills the width of its cell on one line and ends in an ellipsis when it is longer; give it a `title` for the whole text. */
  truncate?: boolean;
  /** Two lines, then an ellipsis; give it a `title` for the whole text. */
  clamp?: boolean;
  /** Never wraps, also where its row has no room: a label or an ID. */
  nowrap?: boolean;
  /**
   * An ID that is wider than its room loses the end of what stands before this index (`idTailStart`), never the rest. Takes a string child
   * and a `title`.
   */
  keepEnd?: number;
  /** Breaks inside a word where the line has no room: a long address. */
  breakAnywhere?: boolean;
  /** A block that keeps the line breaks and spaces of the text and wraps where the line has no room: a licence file. */
  preformatted?: boolean;
};

/**
 * An ID in a room too short for it: what stands before `at` ends in an ellipsis, the rest stays. All inline, so that what is read
 * or selected stays one line (flex items would put a line break into it). The room must not wrap (`whitespace-nowrap`).
 */
export function KeptEnd({ id, at }: { id: string; at: number }) {
  return (
    <>
      {/* A whole number of characters, so that no blank stands between the ellipsis and the rest; the half pixel is for rounding. */}
      <span
        className="inline-block max-w-[calc(100%-var(--tail))] overflow-x-clip align-bottom text-ellipsis supports-[width:round(down,1px,1px)]:max-w-[calc(round(down,100%-var(--tail),1ch)+0.5px)]"
        style={{ '--tail': `${id.length - at}ch` } as CSSProperties}
      >
        {id.slice(0, at)}
      </span>
      {id.slice(at)}
    </>
  );
}

/** Text in one role (`<Text variant="id">beans-1</Text>`); `render` sets the element (`render={<h2 />}`), a span by default. */
export function Text({ variant, tone, truncate = false, clamp = false, nowrap = false, breakAnywhere = false, preformatted = false, keepEnd, render, ...props }: TextProps) {
  const className = `${ROLE[variant]} ${tone ? TONE[tone] : COLOUR[variant]}${truncate ? ' block truncate' : ''}${clamp ? ' line-clamp-2 min-w-0 wrap-anywhere' : ''}${nowrap ? ' shrink-0 whitespace-nowrap' : ''}${breakAnywhere ? ' block min-w-0 wrap-anywhere' : ''}${preformatted ? ' block whitespace-pre-wrap wrap-anywhere' : ''}${keepEnd === undefined ? '' : ' relative'}`;
  // Screen readers and the browser's find get the ID in one piece, a selection copies it once.
  const cut =
    keepEnd !== undefined && typeof props.children === 'string'
      ? {
          children: (
            <>
              <span aria-hidden>
                <KeptEnd id={props.children} at={keepEnd} />
              </span>
              <span className="sr-only select-none">{props.children}</span>
            </>
          )
        }
      : {};
  return useRender({ defaultTagName: 'span', render, props: mergeProps<'span'>({ className }, { ...props, ...cut }) });
}
