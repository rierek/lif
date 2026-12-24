import { CirclePlay } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ReadyToggleProps {
  /** Whether Ready is on: only the items that can be worked on now show. */
  on: boolean;
  /** Called with the next value when a person presses it. */
  onChange: (on: boolean) => void;
}

// The on state (owner pick, toolbar look A, beans-c7fv): the brand tint and a ring. The tint alone is too faint for WCAG 1.4.11, so the
// ring is the cue that is not the fill; `aria-pressed` carries it for a screen reader.
const TINT =
  'data-pressed:bg-brand-soft data-pressed:text-brand data-pressed:ring-1 data-pressed:ring-inset data-pressed:ring-brand data-pressed:hover:bg-brand-soft data-pressed:hover:text-brand';
// In a narrow toolbar (a phone) the word gives way: the glyph stays a square of the control height, the name stays for the tooltip and the screen reader.
const NARROW = '@max-md:min-w-(--control-height) @max-md:px-0';

/**
 * The one-click quick filter Ready: the items that can be worked on now, by the rule of `lif list --ready` and `lif next`. A ghost button
 * with a glyph and the word that shows its on state by a tint and a ring (`aria-pressed`).
 */
export function ReadyToggle({ on, onChange }: ReadyToggleProps) {
  return (
    <Button icon={CirclePlay} label="Ready" aria-pressed={on} data-pressed={on || undefined} data-testid="filter-ready" onClick={() => onChange(!on)} className={`${TINT} ${NARROW}`}>
      <span className="@max-md:sr-only">Ready</span>
    </Button>
  );
}
