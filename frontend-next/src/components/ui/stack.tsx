import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// Written out in full: Tailwind finds a class only as a whole string.
const GAP = { 1: 'gap-1', 2: 'gap-2', 3: 'gap-3', 4: 'gap-4' } as const;
const DIRECTION = { column: 'flex-col', row: 'flex-row' } as const;
const JUSTIFY = { start: 'justify-start', between: 'justify-between' } as const;
const ALIGN = { stretch: 'items-stretch', start: 'items-start', center: 'items-center' } as const;
// `dim` recedes by colour, never by opacity (DESIGN.md): every text inside takes `text-dim`, over the colours the parts set.
const TONE = { default: '', dim: 'text-text-dim **:text-text-dim' } as const;

export type StackProps = Omit<ComponentProps<'div'>, 'className' | 'style'> & {
  /** The space between the children, a step of the spacing scale (`gap-1` = 0.25rem); none without it. */
  gap?: keyof typeof GAP;
  /** `column` (default): the children one below the other. `row`: side by side. */
  direction?: keyof typeof DIRECTION;
  /** Along the line: `start` (default) packs the children at the start, `between` spreads them to both ends. */
  justify?: keyof typeof JUSTIFY;
  /** Across the line: `stretch` (default) makes each child as wide (column) or tall (row) as the stack; `start` and `center` keep their own size. */
  align?: keyof typeof ALIGN;
  /** The children that do not fit the line go on to the next one (a row of a narrow head). */
  wrap?: boolean;
  /** `dim`: the content may be out of date (a stale connection) and recedes by colour. `text-dim` passes AA on every surface of the ladder and on the selected wash. */
  tone?: keyof typeof TONE;
};

/** Children in one line, a fixed gap apart. Further props (`ref`, `data-*`, `aria-*`) go to the frame. */
export function Stack({ gap, direction = 'column', justify = 'start', align = 'stretch', wrap = false, tone = 'default', ...props }: StackProps) {
  return <div {...props} className={cn('flex', DIRECTION[direction], JUSTIFY[justify], ALIGN[align], wrap && 'flex-wrap', gap && GAP[gap], TONE[tone])} />;
}
