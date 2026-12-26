import { cn } from '@/lib/utils';

type CountMarkProps = {
  /** How many; nothing shows at 0, "99+" above 99. */
  count: number;
  /** `row`: at the end of the row of a navigation. `glyph`: at the upper right of the glyph it stands in (the parent is `relative`). `tab`: the same on a tab of the bottom bar, lower, inside the bar. */
  placement?: 'row' | 'glyph' | 'tab';
};

/** A number of things that are wrong, beside a place of the navigation. It is hidden from a screen reader: the name of the link says it. */
export function CountMark({ count, placement = 'row' }: CountMarkProps) {
  if (count <= 0) return null;
  const shown = count > 99 ? '99+' : String(count);
  return (
    // Drawn by CSS, so it is no text of the link: the name of the link says the number in its own words ("Problems, 3 errors").
    <span
      aria-hidden
      data-count-mark={shown}
      className={cn(
        'text-meta font-medium tabular-nums text-status-danger after:content-[attr(data-count-mark)]',
        placement === 'row' ? 'ml-auto shrink-0' : ['absolute -right-4 rounded-full bg-status-danger-soft px-0.5 leading-4', placement === 'tab' ? '-top-2.5' : '-top-3.5']
      )}
    />
  );
}
