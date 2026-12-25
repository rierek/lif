import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

interface WaveLineProps {
  /** The trail to the root: the ancestors. A narrow line leaves it out. */
  trail?: ReactNode;
  /** The root: its title, or the menu of it and its siblings. It gives way with an ellipsis. */
  root: ReactNode;
  /** A narrow line keeps the trail, for a window where nothing else leads up (a phone). */
  keepTrail?: boolean;
  /** "4 waves · 1 redundant" or "No dependencies yet". A narrow line leaves it out. */
  note?: string;
  /** The critical path is marked on the board: the line names it beside a sample of its line. A narrow line leaves the name out. */
  critical?: boolean;
  /** "Clear all" while a search or filter matches no card. */
  clear?: ReactNode;
  /** The zoom buttons. A narrow line leaves them out. */
  zoom?: ReactNode;
  /** The Fit button. */
  fit?: ReactNode;
  /**
   * What a person does to a dependency: it takes the place of the titles. `null`: nothing now, but the region that announces it
   * stands, so its first words are heard. Left out: a board that changes no dependency.
   */
  bar?: ReactNode;
  /** How to draw the first dependency, after the note: with a mouse and keys, or by touch. A line under 40rem leaves it out. */
  hint?: { mouse: string; touch: string };
}

/**
 * The row above the Waves board: where the board is, what it holds and how close it is seen. It keeps one height, so nothing below it
 * jumps, and never wraps: below 30rem only the root and Fit stay. Only the bar of a dependency may take more lines; while it shows,
 * the row grows and does not shrink, so the board does not move to and fro under a pointer that aims.
 */
export function WaveLine({ trail, keepTrail = false, root, note, critical = false, clear, zoom, fit, bar, hint }: WaveLineProps) {
  const drawing = !!bar;
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const line = row.current!;
    line.style.minHeight = drawing ? `${line.offsetHeight}px` : '';
  });
  return (
    <div data-testid="wave-line" className="@container">
      <div ref={row} className={cn('flex min-w-0 items-center gap-3 overflow-hidden px-0.5', drawing ? 'min-h-10 pointer-coarse:min-h-11' : 'h-10 pointer-coarse:h-11')}>
        {bar !== undefined && (
          <div role="status" className={drawing ? 'flex min-w-0 flex-1 items-center' : 'sr-only'}>
            {bar}
          </div>
        )}
        {!drawing && (
          <>
            {/* The titles give way, each with an ellipsis; the count and the name of the critical path keep their full width. */}
            {trail && <div className={cn('-mr-2 min-w-16', !keepTrail && '@max-[30rem]:hidden')}>{trail}</div>}
            <div className="min-w-12 *:max-w-full">{root}</div>
            {note && (
              // Beside "Clear all" a narrow line has no room for the counts; the toolbar says how many match.
              <div className={cn('flex shrink-0 gap-1 whitespace-nowrap', clear ? '@max-[40rem]:hidden' : '@max-[34rem]:hidden')}>
                <Text variant="meta" title={note}>
                  {note}
                </Text>
                {hint && (
                  <>
                    <span className="flex @max-[40rem]:hidden pointer-coarse:hidden">
                      <Text variant="meta">· {hint.mouse}</Text>
                    </span>
                    <span className="hidden pointer-coarse:flex pointer-coarse:@max-[40rem]:hidden">
                      <Text variant="meta">· {hint.touch}</Text>
                    </span>
                  </>
                )}
              </div>
            )}
            {critical && (
              <div className={cn('-ml-2 flex shrink-0 whitespace-nowrap', clear ? '@max-[40rem]:hidden' : '@max-[30rem]:hidden')}>
                <Text variant="meta">
                  {'· '}
                  <span aria-hidden className="mr-1 inline-block w-4 border-t-3 border-brand align-middle" />
                  Critical path
                </Text>
              </div>
            )}
          </>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {clear}
          {zoom && <div className="flex gap-1 @max-[30rem]:hidden">{zoom}</div>}
          {/* Beside the bar a narrow line keeps only what it needs: its buttons. */}
          {/* One wrapper with and without the bar: the button stays the same element and keeps the focus. */}
          <div className={cn('flex', drawing && '@max-[30rem]:hidden')}>{fit}</div>
        </div>
      </div>
    </div>
  );
}
