import { Link } from '@tanstack/react-router';
import { House } from 'lucide-react';
import { useEffect, useRef } from 'react';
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
}

/** One saved view as a link: middle click and the browser menu work. Lower than a place of the navigation, full height on touch. */
export function SavedViewRow({ search, name, glyph, tone, home = false, current, onOpen, managed = false }: SavedViewRowProps) {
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
      onClick={onOpen}
      className={cn(
        'flex min-h-(--row-height) items-center gap-3 rounded-md px-3.5 text-text hover:bg-accent aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium',
        // With a pointer the dots show over the row only while it is meant; on touch they stand.
        managed && 'group-focus-within:bg-accent group-hover:bg-accent pointer-fine:group-focus-within:pr-9 pointer-fine:group-hover:pr-9 pointer-coarse:pr-12'
      )}
    >
      <Icon glyph={glyph} tone={tone} />
      <span className="truncate" title={name}>
        {name}
      </span>
      {home && <Icon glyph={House} size="small" dim label="Home page" />}
    </Link>
  );
}
