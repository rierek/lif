import { Link, useSearch } from '@tanstack/react-router';
import { CountMark } from '@/components/ui/count-mark';
import { Icon } from '@/components/ui/icon';
import { countWords } from '@/lib/count-words';
import { cn } from '@/lib/utils';
import type { Destination } from './destinations';
import { navigationName, ROW_RING } from './navigation-row';

// The current place takes the brand wash (`aria-current="page"`, set by Link); every link is a 44 px target or larger.
const LINK = 'flex rounded-md text-text hover:bg-accent aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium';
// Written out in full: Tailwind finds a class only as a whole string.
const DENSITY = {
  row: { list: 'flex flex-col gap-1', link: cn('min-h-11 items-center gap-3 px-3.5', ROW_RING) },
  tab: { list: 'flex', link: 'min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-none text-xs' }
} as const;

type NavigationListProps = {
  /** The places, in order: route, name, glyph. */
  destinations: readonly Destination[];
  /** `row`: glyph and name in a column (the Sidebar). `tab`: glyph above a small name, side by side across the width (the bottom bar). */
  density: keyof typeof DENSITY;
  /** `row` only: the names fade out and each link keeps its name as accessible name and tooltip (the collapsed Sidebar); the glyphs stay where they are. */
  collapsed?: boolean;
  /** The accessible name of the navigation landmark. */
  label?: string;
  /** The errors of the integrity report. With the warnings they are the number beside "Problems", none at 0. */
  errors?: number;
  /** The warnings of the integrity report: the number has the warning tone while there is no error. */
  warnings?: number;
} & { [data: `data-${string}`]: string | undefined };

/** The links to the places of the app as one navigation landmark; the link of the current place is marked. */
export function NavigationList({ destinations, density, collapsed = false, label = 'Main', errors = 0, warnings = 0, ...data }: NavigationListProps) {
  const look = DENSITY[density];
  // An open saved view is the current entry, so "Items" is not: its link then wants the plain list, with no search at all.
  const inView = useSearch({ strict: false, select: (search: { view?: string }) => search.view?.includes('saved=') });
  return (
    <nav {...data} aria-label={label} className={look.list}>
      {destinations.map((d) => {
        const count = d.to === '/problems' ? errors + warnings : 0;
        const tone = errors > 0 ? 'danger' : 'warning';
        // "Problems, 3 errors, 2 warnings", as the name and as the tooltip.
        const name = count > 0 ? `${d.label}, ${countWords(errors, warnings)}` : undefined;
        const atGlyph = density === 'tab' || collapsed;
        return (
          <Link key={d.to} to={d.to} activeOptions={{ exact: inView }} aria-label={name} title={name ?? (collapsed ? d.label : undefined)} className={cn(LINK, look.link)}>
            {atGlyph && count > 0 ? (
              <span className="relative flex">
                <Icon glyph={d.glyph} />
                <CountMark count={count} tone={tone} placement={density === 'tab' ? 'tab' : 'glyph'} />
              </span>
            ) : (
              <Icon glyph={d.glyph} />
            )}
            <span className={navigationName(collapsed)}>{d.label}</span>
            {!atGlyph && <CountMark count={count} tone={tone} />}
          </Link>
        );
      })}
    </nav>
  );
}
