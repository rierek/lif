import type { ReactNode } from 'react';
import { Surface } from '@/components/ui/surface';
import { NAVIGATION_ID } from '@/lib/use-navigation-collapsed';
import { cn } from '@/lib/utils';
import { ToastRegion } from '@/components/ui/toast-region';

type AppShellProps = {
  /** The width class of the window (`useBreakpoint()`): `desktop` and `tablet` a navigation column, `phone` a bottom bar and touch targets in the top bar. */
  variant: 'desktop' | 'tablet' | 'phone';
  /** The navigation beside the page on a desktop or a tablet (the Sidebar, which sets its own width); a phone leaves it out. */
  navigation?: ReactNode;
  /** The bar above the page (TopNavigation). */
  topNavigation: ReactNode;
  /** The page. */
  main: ReactNode;
  /** Below the page (PageFooter); it brings its own landmark. */
  footer?: ReactNode;
  /** The navigation across the bottom of a phone (BottomNavigation); a desktop and a tablet leave it out, and so does a phone with nothing to choose between. */
  bottomNavigation?: ReactNode;
  /** Dialogs that belong to no page; they draw in portals. */
  overlays?: ReactNode;
};

/** The frame of every page: navigation, top bar, main area and footer, arranged for a desktop, a tablet or a phone. */
export function AppShell({ variant, navigation, topNavigation, main, footer, bottomNavigation, overlays }: AppShellProps) {
  const phone = variant === 'phone';
  const bottom = phone && bottomNavigation;
  return (
    // The safe areas (notch, status bar, home indicator) are 0 everywhere else: `viewport-fit=cover` in index.html.
    <Surface className="flex min-h-dvh pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]" data-variant={variant}>
      {!phone && (
        <Surface
          level="shell"
          render={
            <aside
              id={NAVIGATION_ID}
              className="sticky top-0 grid h-dvh shrink-0 border-r border-border pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            />
          }
        >
          {navigation}
        </Surface>
      )}
      {/* On a phone the column keeps the room of the bottom bar free, so the end of the page and the footer stay above it. */}
      <div className={cn('flex min-w-0 flex-1 flex-col', bottom ? 'pb-[max(calc(4rem+env(safe-area-inset-bottom)),var(--notices-cover,0px))]' : 'pb-[max(env(safe-area-inset-bottom),var(--notices-cover,0px))]')}>
        {/* On a phone every control of the top bar is a 44 px touch target, whatever the pointer (lif-theme.css). */}
        <Surface
          level="shell"
          render={<header className="grid grid-cols-[minmax(0,1fr)] min-h-12 items-center border-b border-border px-3 pt-[env(safe-area-inset-top)] max-md:sticky max-md:top-0 max-md:z-20" data-pointer={phone ? 'coarse' : undefined} />}
        >
          {topNavigation}
        </Surface>
        <main className="flex-1 p-4">{main}</main>
        {footer}
        {/* The one place of the messages of every page: in this column, so it stands over the content, not over the navigation. */}
        <ToastRegion />
      </div>
      {bottom && <Surface level="shell" render={<div className="fixed inset-x-0 bottom-0 z-10 border-t border-border pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]" />}>{bottomNavigation}</Surface>}
      {overlays}
    </Surface>
  );
}
