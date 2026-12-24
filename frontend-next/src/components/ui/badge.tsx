import type { ReactNode } from 'react';
import type { Glyph } from '@/lib/glyphs';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { StatusIndicator } from './status-indicator';

const APPEARANCE = {
  plain: 'gap-1',
  outline: 'w-fit shrink-0 gap-1 rounded-sm border border-border-strong px-1 text-xs text-text-muted',
  // The one round shape (DESIGN.md Shapes, exception): a tag, a free word a person gave the item.
  pill: 'w-fit shrink-0 gap-1 rounded-full border border-border-strong px-2 text-xs text-text-muted'
} as const;

type BadgeProps = {
  /** The name or state the badge shows; it carries the meaning. */
  children: ReactNode;
  /** A workflow colour name: a StatusIndicator dot leads the text. */
  color?: string;
  /** `plain` takes the text around it; `outline` is a small framed label ("all done"); `pill` a round framed tag. */
  appearance?: keyof typeof APPEARANCE;
  /** Stands for a text `children` in a container below 32rem; the text is then its accessible name and tooltip. */
  icon?: Glyph;
  /** A small control after the text (the remove button of a tag); the badge tucks it into its edge so the frame keeps its height. */
  trailing?: ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/** A short name or state, led by a colour dot or framed. The text carries the meaning; the dot only supports it. */
export function Badge({ children, color, appearance = 'plain', icon, trailing, ...data }: BadgeProps) {
  return (
    <span {...data} className={cn('inline-flex items-center', APPEARANCE[appearance])}>
      {color !== undefined && <StatusIndicator color={color} />}
      {icon ? (
        <>
          <span className="hidden @max-lg:inline-flex">
            <Icon glyph={icon} label={String(children)} size="small" />
          </span>
          <span className="@max-lg:hidden">{children}</span>
        </>
      ) : (
        children
      )}
      {trailing && <span className="-my-1 -mr-1.5 inline-flex">{trailing}</span>}
    </span>
  );
}
