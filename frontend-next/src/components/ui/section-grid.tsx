import type { HTMLAttributes, ReactNode, Ref } from 'react';

type SectionGridProps = {
  /** The sections, in reading order: it is also their order in one column, and row by row in two. */
  children: ReactNode;
  /** The element, for a host that moves the focus over the rows of its sections. */
  ref?: Ref<HTMLDivElement>;
  /** Keys pressed in any section. */
  onKeyDown?: HTMLAttributes<HTMLDivElement>['onKeyDown'];
  /** The focus moves inside any section. */
  onFocus?: HTMLAttributes<HTMLDivElement>['onFocus'];
} & { [data: `data-${string}`]: string | undefined };

/**
 * Sections of a page in one column, or in two from 60rem of its own width (not of the window), so an opening drawer brings
 * them back to one.
 */
export function SectionGrid({ children, ...props }: SectionGridProps) {
  return (
    <div {...props} className="@container">
      <div className="grid grid-cols-1 items-start gap-x-6 gap-y-5 @min-[60rem]:grid-cols-2">{children}</div>
    </div>
  );
}
