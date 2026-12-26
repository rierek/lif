import type { CSSProperties, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';

export interface SplitViewProps {
  /** The list or other main content. */
  main: ReactNode;
  /**
   * The panel beside `main`. It is no child of the side column: it portals itself into it (`sideRef`) while `docked`, and is
   * free to show as a modal when not, where there is no column.
   */
  side: ReactNode;
  /** The side column is there beside `main`. Without it `main` has the whole width. */
  docked: boolean;
  /** The width of the side column, a CSS length. Default 28rem, one side sheet. */
  sideWidth?: string;
  /** The side column takes the whole width; `main` keeps its width and scroll but leaves the view, the tab order and the accessibility tree. */
  expanded: boolean;
  /** The name of the side column (a landmark). */
  sideLabel: string;
  /** The height a panel in the side column may take, a CSS length; it reads it as `--dock-h`. `null` until measured. */
  sideHeight: string | null;
  /** The frame of `main`, for a measure of its room. */
  mainRef?: Ref<HTMLDivElement>;
  /** The side column, the target of the panel's portal. */
  sideRef?: Ref<HTMLElement>;
}

/** Main content and a docked side panel in two columns; the panel can expand over the whole width. */
export function SplitView({ main, side, docked, sideWidth = '28rem', expanded, sideLabel, sideHeight, mainRef, sideRef }: SplitViewProps) {
  return (
    <div
      className={docked ? cn('grid items-start', expanded ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_var(--side-w)] gap-4') : undefined}
      style={docked ? ({ '--side-w': sideWidth } as CSSProperties) : undefined}
    >
      <div ref={mainRef} className={cn('min-w-0', docked && expanded && 'invisible h-0 overflow-hidden')}>
        {main}
      </div>
      {docked && (
        <aside ref={sideRef} aria-label={sideLabel} className="min-w-0" style={sideHeight ? ({ '--dock-h': sideHeight } as CSSProperties) : undefined} />
      )}
      {side}
    </div>
  );
}
