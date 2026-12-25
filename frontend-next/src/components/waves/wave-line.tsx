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
  /** "Critical path: 5 items", after a sample of its line; only while the path is marked. A narrow line leaves it out. */
  path?: string;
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
export function WaveLine({ trail, keepTrail = false, root, note, path, clear, zoom, fit }: WaveLineProps) {
  return (
    <div data-testid="wave-line" className="@container">
      <div className="flex h-10 min-w-0 items-center gap-3 overflow-hidden px-0.5 pointer-coarse:h-11">
        {/* The trail gives way first, then the count, the root last. */}
        <div className="flex min-w-0 items-center gap-1">
          {trail && <div className={cn('min-w-0 shrink-[4]', !keepTrail && '@max-[30rem]:hidden')}>{trail}</div>}
          <div className="min-w-12 shrink *:max-w-full">{root}</div>
        </div>
        {note && (
          <div className="min-w-0 shrink-[2] @max-[30rem]:hidden">
            <Text variant="meta" truncate title={path ? `${note} · ${path}` : note}>
              {note}
              {path && (
                <>
                  {' · '}
                  <span aria-hidden className="mr-1 inline-block w-4 border-t-3 border-brand align-middle" />
                  {path}
                </>
              )}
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
