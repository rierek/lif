import type { ReactNode } from 'react';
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
}

/**
 * The row above the Waves board: where the board is, what it holds and how close it is seen. It keeps one height, so nothing below it
 * jumps, and never wraps: below 30rem only the root and Fit stay.
 */
export function WaveLine({ trail, keepTrail = false, root, note, critical = false, clear, zoom, fit }: WaveLineProps) {
  return (
    <div data-testid="wave-line" className="@container">
      <div className="flex h-10 min-w-0 items-center gap-3 overflow-hidden px-0.5 pointer-coarse:h-11">
        {/* The titles give way, each with an ellipsis; the count and the name of the critical path keep their full width. */}
        {trail && <div className={cn('-mr-2 min-w-16 shrink-[100]', !keepTrail && '@max-[30rem]:hidden')}>{trail}</div>}
        <div className="min-w-12 shrink-[100] *:max-w-full">{root}</div>
        {note && (
          <div className="shrink-0 whitespace-nowrap @max-[30rem]:hidden">
            <Text variant="meta" title={note}>
              {note}
            </Text>
          </div>
        )}
        {critical && (
          <div className="-ml-2 flex shrink-0 whitespace-nowrap @max-[30rem]:hidden">
            <Text variant="meta">
              {'· '}
              <span aria-hidden className="mr-1 inline-block w-4 border-t-3 border-brand align-middle" />
              Critical path
            </Text>
          </div>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {clear}
          {zoom && <div className="flex gap-1 @max-[30rem]:hidden">{zoom}</div>}
          {fit}
        </div>
      </div>
    </div>
  );
}
