import { Link, Outlet } from '@tanstack/react-router';
import { useId } from 'react';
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
const GEAR =
  'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z';

/**
 * The phone's settings: one 44 px gear in the header that opens the theme choice. The platform's popover does it (light dismiss, Escape,
 * focus back to the button), so the shell needs no popover library.
 */
function PhoneSettings() {
  const id = useId();
  return (
    <div className="md:hidden">
      <button type="button" popoverTarget={id} aria-label="Settings" className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-md text-text hover:bg-accent">
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d={GEAR} />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </button>
      <div id={id} popover="auto" className="m-0 inset-auto top-12 right-3 rounded-md border border-border bg-canvas p-2 text-text shadow-md">
        <ThemeControl {...THEME} className={touchChoices} />
      </div>
    </div>
  );
}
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
          <PhoneSettings />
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
