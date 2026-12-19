import { Link } from '@tanstack/react-router';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import type { Destination } from './destinations';

// The current place takes the brand wash (`aria-current="page"`, set by Link); every link is a 44 px target or larger.
const LINK = 'flex rounded-md text-text hover:bg-accent aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium';
// Written out in full: Tailwind finds a class only as a whole string.
const DENSITY = {
  row: { list: 'flex flex-col gap-1', link: 'min-h-11 items-center gap-2 px-3', glyph: false },
  rail: { list: 'flex flex-col gap-1', link: 'min-h-14 flex-col items-center justify-center gap-1 px-1 text-xs', glyph: true },
  tab: { list: 'flex', link: 'min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-none text-xs', glyph: true }
} as const;

type NavigationListProps = {
  /** The places, in order: route, name, glyph. */
  destinations: readonly Destination[];
  /** `row`: names in a column (the sidebar). `rail`: glyph above a small name, in a narrow column (the rail). `tab`: glyph above a small name, side by side across the width (the bottom bar). */
  density: keyof typeof DENSITY;
  /** The accessible name of the navigation landmark. */
  label?: string;
} & { [data: `data-${string}`]: string | undefined };

/** The links to the places of the app as one navigation landmark; the link of the current place is marked. */
export function NavigationList({ destinations, density, label = 'Main', ...data }: NavigationListProps) {
  const look = DENSITY[density];
  return (
    <nav {...data} aria-label={label} className={look.list}>
      {destinations.map((d) => (
        <Link key={d.to} to={d.to} className={cn(LINK, look.link)}>
          {look.glyph && <Icon glyph={d.glyph} />}
          {d.label}
        </Link>
      ))}
    </nav>
  );
}
