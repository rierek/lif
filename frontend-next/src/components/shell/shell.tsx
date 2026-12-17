import { Link, Outlet } from '@tanstack/react-router';
import { ConnectionIndicator } from '@/components/connection-indicator';
import { ThemeControl } from '@/components/theme-control/theme-control';
import { useApplyTheme } from '@/components/theme-control/theme-store';
import { Surface } from '@/components/ui/surface';
import { cn } from '@/lib/utils';
import { DESTINATIONS } from './destinations';
import { THEME } from './theme';

const linkClass = 'flex min-h-11 items-center rounded-md px-3 text-text hover:bg-accent aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium';

/** Every choice of the theme control is a touch target of at least 44 px (the control itself is the kit's). */
const touchChoices = '[&>label]:flex [&>label]:min-h-11 [&>label]:min-w-11 [&>label]:items-center [&>label]:justify-center';
/** The same under a coarse pointer only: the sidebar stays compact for a mouse and fits a finger on a touch tablet. */
const coarseChoices =
  'pointer-coarse:[&>label]:flex pointer-coarse:[&>label]:min-h-11 pointer-coarse:[&>label]:min-w-11 pointer-coarse:[&>label]:items-center pointer-coarse:[&>label]:justify-center';

/** Sidebar from 768 px up, bottom navigation below it; the theme control sits in the sidebar or in the top bar. */
export function Shell() {
  useApplyTheme(THEME);
  return (
    <Surface className="min-h-dvh md:flex">
      <Surface
        level="shell"
        render={<aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-4 border-r border-border p-3 md:flex" />}
      >
        <span className="px-3 py-2 text-lg font-semibold">lif</span>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
          {DESTINATIONS.map((d) => (
            <Link key={d.to} to={d.to} className={linkClass}>
              {d.label}
            </Link>
          ))}
        </nav>
        <ThemeControl {...THEME} className={cn('self-start', coarseChoices)} />
      </Surface>
      <div className="flex min-w-0 flex-1 flex-col">
        <Surface level="shell" render={<header className="flex min-h-12 items-center gap-2 border-b border-border px-3" />}>
          <span className="text-lg font-semibold md:hidden">lif</span>
          {/* Slot of the connection indicator; the indicator brings its own data-testid. */}
          <div data-slot="connection" className="ml-auto">
            <ConnectionIndicator />
          </div>
          <ThemeControl {...THEME} className={cn('md:hidden', touchChoices)} />
        </Surface>
        <main className="flex-1 p-4 pb-20 md:pb-4">
          <Outlet />
        </main>
      </div>
      <Surface
        level="shell"
        render={<nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 flex border-t border-border md:hidden" />}
      >
        {DESTINATIONS.map((d) => (
          <Link key={d.to} to={d.to} className={cn(linkClass, 'min-h-14 flex-1 justify-center rounded-none')}>
            {d.label}
          </Link>
        ))}
      </Surface>
    </Surface>
  );
}
