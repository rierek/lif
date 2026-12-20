import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type PageHeaderProps = {
  /** The name of the page, its `h1`. On a phone it is visually hidden: the bottom bar names the place. */
  title: string;
  /** Controls for the whole page, at the end of the line (the milestone choice of the roadmap). */
  actions?: ReactNode;
};

/** The head of a page: its title and the actions for the whole page. */
export function PageHeader({ title, actions }: PageHeaderProps) {
  // Without actions a phone shows nothing here, so the whole line leaves the layout and adds no gap.
  return (
    <div className={cn('flex items-center justify-between gap-3', !actions && 'max-md:sr-only')}>
      {/* No cn() here: tailwind-merge takes text-heading (a size) for a colour and drops it beside text-text. */}
      <h1 className={`text-heading text-text${actions ? ' max-md:sr-only' : ''}`}>{title}</h1>
      {actions}
    </div>
  );
}
