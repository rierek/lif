import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';

// Written out in full: Tailwind finds a class only as a whole string.
const TWO_FROM = { wide: '@min-[60rem]:grid-cols-2', dialog: '@min-[40rem]:grid-cols-2' } as const;

type SectionGridProps = {
  /** The sections, in reading order: it is also their order in one column, and row by row in two. */
  children: ReactNode;
  /** Two columns from this width of its own: `wide` (60rem, default), `dialog` (40rem, the body of a large dialog). */
  twoFrom?: keyof typeof TWO_FROM;
  /** The element, for a host that moves the focus over the rows of its sections. */
  ref?: Ref<HTMLDivElement>;
  /** Keys pressed in any section. */
  onKeyDown?: HTMLAttributes<HTMLDivElement>['onKeyDown'];
  /** The focus moves inside any section. */
  onFocus?: HTMLAttributes<HTMLDivElement>['onFocus'];
} & { [data: `data-${string}`]: string | undefined };

/**
 * Sections of a page in one column, or in two from a width of its own (not of the window), so an opening drawer brings
 * them back to one.
 */
export function SectionGrid({ children, twoFrom = 'wide', ...props }: SectionGridProps) {
  return (
    <div {...props} className="@container">
      <div className={cn('grid grid-cols-1 items-start gap-x-6 gap-y-5', TWO_FROM[twoFrom])}>{children}</div>
    </div>
  );
}
