import { cn } from '@/lib/utils';

type CountMarkProps = {
  /** How many; nothing shows at 0, "99+" above 99. */
  count: number;
  /** `row`: at the end of the row of a navigation. `glyph`: at the upper right of the glyph it stands in (the parent is `relative`). */
  placement?: 'row' | 'glyph';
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
        placement === 'row' ? 'ml-auto shrink-0' : 'absolute -top-2 left-1/2 ml-1 rounded-full bg-status-danger-soft px-1 leading-4'
      )}
    />
  );
}
