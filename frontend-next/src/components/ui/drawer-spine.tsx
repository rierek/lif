import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type DrawerSpineProps = {
  /** `vertical`: a narrow column beside the sheets of a docked stack, the title written downward. `horizontal`: a line above the sheet of a phone. */
  orientation: 'vertical' | 'horizontal';
  /** The accessible name and the tooltip ("Back to Search and facets"): what choosing the spine does. */
  label: string;
  /** The glyph before the title (the type of the item). */
  glyph?: ReactNode;
  /** Called when the spine is chosen. */
  onClick: () => void;
  /** The title the spine shows; one line, cut with an ellipsis. */
  children: ReactNode;
};

// The vertical spine is as tall as a docked sheet (`--dock-h`, set by the SplitView) and sticks like it.
const FORM = {
  vertical:
    'sticky top-4 h-(--dock-h) max-h-[calc(100dvh-2rem)] w-11.5 shrink-0 flex-col justify-start gap-2 rounded-md border border-border bg-shell py-3 text-sm',
  horizontal: 'min-h-(--control-height) w-full justify-start gap-2 border-b border-border py-2 text-sm'
} as const;
const TITLE = { vertical: 'min-h-0 flex-1 truncate [writing-mode:vertical-rl]', horizontal: 'min-w-0 truncate' } as const;

/** An earlier step of a stack of sheets, folded to a strip: its glyph and title. Choosing it goes back to that step. */
export function DrawerSpine({ orientation, label, glyph, onClick, children }: DrawerSpineProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-orientation={orientation}
      onClick={onClick}
      className={cn(
        'inline-flex cursor-pointer items-center text-text-muted hover:bg-inset hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring',
        FORM[orientation]
      )}
    >
      {glyph}
      <span className={TITLE[orientation]}>{children}</span>
    </button>
  );
}
