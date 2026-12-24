import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type PageHeaderProps = {
  /** The name of the page, its `h1`. On a phone it is visually hidden: the bottom bar names the place. */
  title: string;
  /** Controls for the whole page, at the end of the line (the milestone choice of the roadmap). */
  actions?: ReactNode;
  /** The title shows on a phone too: a list that can be a saved view names it. */
  keepTitle?: boolean;
};

/** The head of a page: its title and the actions for the whole page. */
export function PageHeader({ title, actions, keepTitle = false }: PageHeaderProps) {
  // Without actions a phone shows nothing here, so the whole line leaves the layout and adds no gap.
  // The line is as high as a control, so buttons that come and go move nothing below it; a narrow one wraps.
  return (
    <div className={cn('flex min-h-(--control-height) flex-wrap items-center justify-between gap-x-3 gap-y-2', !actions && !keepTitle && 'max-md:sr-only')}>
      {/* No cn() here: tailwind-merge takes text-heading (a size) for a colour and drops it beside text-text. */}
      <h1 className={`-order-2 text-heading text-text wrap-anywhere${actions && !keepTitle ? ' max-md:sr-only' : ''}`}>{title}</h1>
      {actions}
    </div>
  );
}
