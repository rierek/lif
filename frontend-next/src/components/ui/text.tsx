import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import { splitId } from '@/lib/split-id';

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
  /** An ID that is wider than its room loses the end of its prefix, never the part after the last hyphen. Takes a string child and a `title`. */
  keepEnd?: boolean;
};

/**
 * An ID in a room too short for it: the prefix ends in an ellipsis, the part after it stays. Screen readers get the ID in one piece and a
 * selection copies it as it is (flex items would add a space to the name and a line break to the copy).
 */
function keptEnd(id: string) {
  const [head, tail] = splitId(id);
  return (
    <>
      <span aria-hidden>
        <span className="inline-block overflow-x-clip text-ellipsis" style={{ maxWidth: `calc(100% - ${tail.length}ch)` }}>
          {head}
        </span>
        {tail}
      </span>
      <span className="sr-only select-none before:content-[attr(data-id-text)]" data-id-text={id} />
    </>
  );
}

/** Text in one role (`<Text variant="id">beans-1</Text>`); `render` sets the element (`render={<h2 />}`), a span by default. */
export function Text({ variant, tone, truncate = false, clamp = false, nowrap = false, keepEnd = false, render, ...props }: TextProps) {
  const className = `${ROLE[variant]} ${tone ? TONE[tone] : COLOUR[variant]}${truncate ? ' block truncate' : ''}${clamp ? ' line-clamp-2 min-w-0 wrap-anywhere' : ''}${nowrap ? ' shrink-0 whitespace-nowrap' : ''}${keepEnd ? ' relative' : ''}`;
  const cut = keepEnd && typeof props.children === 'string' ? { children: keptEnd(props.children) } : {};
  return useRender({ defaultTagName: 'span', render, props: mergeProps<'span'>({ className }, { ...props, ...cut }) });
}
