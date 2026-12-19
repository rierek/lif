import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// Written out in full: Tailwind finds a class only as a whole string.
const GAP = { 1: 'gap-1', 2: 'gap-2', 3: 'gap-3', 4: 'gap-4' } as const;
const DIRECTION = { column: 'flex-col', row: 'flex-row' } as const;

export type StackProps = Omit<ComponentProps<'div'>, 'className' | 'style'> & {
  /** The space between the children, a step of the spacing scale (`gap-1` = 0.25rem); none without it. */
  gap?: keyof typeof GAP;
  /** `column` (default): the children one below the other, each as wide as the stack. `row`: side by side. */
  direction?: keyof typeof DIRECTION;
  /** The content may be out of date (a stale connection): the stack shows it faded. */
  dimmed?: boolean;
};

/** Children in one line, a fixed gap apart. Further props (`ref`, `data-*`, `aria-*`) go to the frame. */
export function Stack({ gap, direction = 'column', dimmed, ...props }: StackProps) {
  return <div {...props} className={cn('flex', DIRECTION[direction], gap && GAP[gap], dimmed && 'opacity-60')} />;
}
