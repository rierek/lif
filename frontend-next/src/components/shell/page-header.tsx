import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type PageHeaderProps = {
  /** The name of the page, its `h1`; a title that has a menu is its button. On a phone it is visually hidden: the bottom bar names the place. */
  title: ReactNode;
  /** The `h1` stays for a screen reader and is not seen: something among the `actions` stands in its place (the name box of a view). */
  titleHidden?: boolean;
  /** Controls for the whole page, at the end of the line (the milestone choice of the roadmap). */
  actions?: ReactNode;
  /**
   * The title shows on a phone too: a list that can be a saved view names it. The line then starts at the left, the title keeps its
   * place whatever grows beside it. A button stands at the top of the end; other controls push themselves there (`ml-auto`).
   */
  keepTitle?: boolean;
  /** The one action that stays at the top of the right end, whatever the rest of the line wraps into ("New item"). */
  end?: ReactNode;
};

/** A name that stays: the badge beside it has its room, and on a phone it takes the rest of the line and wraps in it. */
const KEPT = ' min-h-(--control-height) min-w-0 max-w-[calc(100%-6rem)] content-center self-start max-md:max-w-max max-md:flex-1';

/**
 * The line of a title with an `end`. Narrow (under 32rem), title, actions and `end` share one wrapping line: `end` stays in the first row,
 * and what takes a row of its own (`order-2 basis-full`) has the whole width under it. Without a button among the actions, `end` moves
 * to the right by itself.
 */
const END_LINE =
  'flex items-start gap-3 [&>button]:py-0 @max-[32rem]:flex-wrap @max-[32rem]:items-center @max-[32rem]:gap-y-2 @max-[32rem]:[&>button]:order-1 @max-[32rem]:[&>button]:self-start @max-[32rem]:[&:not(:has(>div>button))>button]:ml-auto';

/** The head of a page: its title and the actions for the whole page. */
export function PageHeader({ title, titleHidden = false, actions, keepTitle = false, end }: PageHeaderProps) {
  // Without actions a phone shows nothing here, so the whole line leaves the layout and adds no gap.
  // The line is as high as a control, so buttons that come and go move nothing below it; a narrow one wraps.
  return (
    <div className={end ? '@container' : 'contents'}>
      <div className={end ? END_LINE : 'contents'}>
        <div className={cn('flex min-h-(--control-height) flex-wrap items-center gap-x-3 gap-y-2', keepTitle ? '[&>button]:ml-auto [&>button]:self-start' : 'justify-between', !actions && !keepTitle && 'max-md:sr-only', end && 'min-w-0 flex-1 @max-[32rem]:contents')}>
          {/* No cn() here: tailwind-merge takes text-heading (a size) for a colour and drops it beside text-text. */}
          <h1 className={titleHidden ? 'sr-only' : `-order-2 text-heading text-text wrap-anywhere${keepTitle ? KEPT : actions ? ' max-md:sr-only' : ''}${end ? ' @max-[32rem]:max-w-max @max-[32rem]:flex-1' : ''}`}>{title}</h1>
          {actions}
        </div>
        {end}
      </div>
    </div>
  );
}
