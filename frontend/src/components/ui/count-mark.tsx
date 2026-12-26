import { cn } from '@/lib/utils';

type CountMarkProps = {
  /** How many; nothing shows at 0, "99+" above 99. */
  count: number;
  /** `row`: at the end of the row of a navigation. `glyph`: at the upper right of the glyph it stands in (the parent is `relative`). `tab`: the same on a tab of the bottom bar, lower, inside the bar. */
  placement?: 'row' | 'glyph' | 'tab';
  /** `danger`: an error is among the things. `warning`: there are only warnings. */
  tone?: 'danger' | 'warning';
};

// Written out in full: Tailwind finds a class only as a whole string.
const TONE = {
  danger: { text: 'text-status-danger', soft: 'bg-status-danger-soft' },
  warning: { text: 'text-status-warning', soft: 'bg-status-warning-soft' }
} as const;

/** A number of things that want attention, beside a place of the navigation. It is hidden from a screen reader: the name of the link says it. */
export function CountMark({ count, placement = 'row', tone = 'danger' }: CountMarkProps) {
  if (count <= 0) return null;
  const shown = count > 99 ? '99+' : String(count);
  return (
    // Drawn by CSS, so it is no text of the link: the name of the link says the number in its own words ("Problems, 3 errors").
    <span
      aria-hidden
      data-count-mark={shown}
      className={cn(
        'text-meta font-medium tabular-nums after:content-[attr(data-count-mark)]',
        TONE[tone].text,
        placement === 'row' ? 'ml-auto shrink-0' : ['absolute -right-4 rounded-full px-0.5 leading-4', TONE[tone].soft, placement === 'tab' ? '-top-2.5' : '-top-3.5']
      )}
    />
  );
}
