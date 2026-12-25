import type { ReactNode } from 'react';
import { Text } from '@/components/ui/text';

interface WaveLineProps {
  /** The trail to the root: the ancestors. A narrow line leaves it out. */
  trail?: ReactNode;
  /** The root: its title, or the menu of it and its siblings. It gives way with an ellipsis. */
  root: ReactNode;
  /** "4 waves · 1 redundant" or "No dependencies yet". A narrow line leaves it out. */
  note?: string;
  /** The zoom buttons. A narrow line leaves them out. */
  zoom?: ReactNode;
  /** The Fit button. */
  fit?: ReactNode;
}

/**
 * The row above the Waves board: where the board is, what it holds and how close it is seen. It keeps one height, so nothing below it
 * jumps, and never wraps: below 30rem only the root and Fit stay.
 */
export function WaveLine({ trail, root, note, zoom, fit }: WaveLineProps) {
  return (
    <div data-testid="wave-line" className="@container">
      <div className="flex h-10 min-w-0 items-center gap-3 overflow-hidden px-0.5 pointer-coarse:h-11">
        {/* The trail gives way first, then the count, the root last. */}
        <div className="flex min-w-0 items-center gap-1">
          {trail && <div className="min-w-0 shrink-[4] @max-[30rem]:hidden">{trail}</div>}
          <div className="min-w-12 shrink *:max-w-full">{root}</div>
        </div>
        {note && (
          <div className="min-w-0 shrink-[2] @max-[30rem]:hidden">
            <Text variant="meta" truncate title={note}>
              {note}
            </Text>
          </div>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {zoom && <div className="flex gap-1 @max-[30rem]:hidden">{zoom}</div>}
          {fit}
        </div>
      </div>
    </div>
  );
}
