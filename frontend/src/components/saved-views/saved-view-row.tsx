import { Link } from '@tanstack/react-router';
import { House } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { ROW_RING } from '@/components/shell/navigation-row';
import { Icon } from '@/components/ui/icon';
import type { Glyph } from '@/lib/glyphs';
import { cn } from '@/lib/utils';

export interface SavedViewRowProps {
  /** The view string the entry opens (`openSearch`); `null` is the plain list, the entry "Items". */
  search: string | null;
  /** The name; a long one ends in an ellipsis and shows whole as tooltip. */
  name: string;
  /** What the view filters, as a glyph. */
  glyph: Glyph;
  /** The workflow colour of the glyph; without one it takes the colour of the text. */
  tone?: string;
  /** The view `/` opens: a small house after the name. */
  home?: boolean;
  /** The open view, marked by the brand wash and `aria-current`, also while the list differs from it. It scrolls into sight. */
  current: boolean;
  /** Called on a click, beside the navigation (a sheet or a panel closes). */
  onOpen?: () => void;
  /** Three dots stand over its end: the name leaves them their room. */
  managed?: boolean;
  /** The number of items the view finds: `null` while not known, left out for a view that shows none. */
  count?: number | null;
}

/** One saved view as a link: middle click and the browser menu work. Lower than a place of the navigation, full height on touch. */
export function SavedViewRow({ search, name, glyph, tone, home = false, current, onOpen, managed = false, count }: SavedViewRowProps) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (current) link.current?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  return (
    <Link
      ref={link}
      to="/items"
      search={search === null ? {} : { view: search }}
      activeOptions={{ exact: true }}
      aria-current={current ? 'page' : undefined}
      // "<name>, <n> items". Not by hidden text: a part taken out of the flow reads with a space before the comma.
      aria-label={typeof count === 'number' ? `${name}, ${count} item${count === 1 ? '' : 's'}${home ? ' Home page' : ''}` : undefined}
      onClick={onOpen}
      className={cn(
        'flex min-h-(--row-height) items-center gap-3 rounded-md px-3.5 text-text hover:bg-accent aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium',
        ROW_RING,
        // With a pointer the dots take the place of the number while the row is meant; on touch both stand.
        managed && 'group-focus-within:bg-accent group-hover:bg-accent pointer-coarse:pr-12'
      )}
    >
      <Icon glyph={glyph} tone={tone} />
      <span className="truncate" title={name}>
        {name}
      </span>
      {home && <Icon glyph={House} size="small" dim label="Home page" />}
      {/* Its room is there before the number, so nothing moves when it comes. */}
      {(managed || count !== undefined) && (
        <span
          aria-hidden
          className={cn(
            'ml-auto min-w-7 shrink-0 text-right text-meta tabular-nums',
            count === 0 ? 'text-text-dim' : 'text-text-muted',
            managed && 'pointer-fine:group-has-data-popup-open:invisible pointer-fine:group-focus-within:invisible pointer-fine:group-hover:invisible'
          )}
        >
          {/* The space keeps the number a word of its own in the text of the link, as in its name. */}
          {typeof count === 'number' && ` ${count}`}
        </span>
      )}
    </Link>
  );
}
