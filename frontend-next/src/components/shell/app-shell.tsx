import type { ReactNode } from 'react';
import { Surface } from '@/components/ui/surface';
import { NAVIGATION_ID } from '@/lib/use-navigation-collapsed';
import { cn } from '@/lib/utils';

type AppShellProps = {
  /** The width class of the window (`useBreakpoint()`): `desktop` and `tablet` a navigation column, `phone` a bottom bar and touch targets in the top bar. */
  variant: 'desktop' | 'tablet' | 'phone';
  /** The navigation beside the page on a desktop or a tablet (Sidebar or NavigationRail); a phone leaves it out. */
  navigation?: ReactNode;
  /** The width of the navigation column: `wide` (default) for the Sidebar, `narrow` for the NavigationRail. */
  navigationWidth?: 'wide' | 'narrow';
  /** The bar above the page (TopNavigation). */
  topNavigation: ReactNode;
  /** The page. */
  main: ReactNode;
  /** Below the page (PageFooter); it brings its own landmark. */
  footer?: ReactNode;
  /** The navigation across the bottom of a phone (BottomNavigation); a desktop and a tablet leave it out. */
  bottomNavigation?: ReactNode;
};

/** The frame of every page: navigation, top bar, main area and footer, arranged for a desktop, a tablet or a phone. */
export function AppShell({ variant, navigation, navigationWidth = 'wide', topNavigation, main, footer, bottomNavigation }: AppShellProps) {
  const phone = variant === 'phone';
  return (
    <Surface className="flex min-h-dvh" data-variant={variant}>
      {!phone && (
        <Surface
          level="shell"
          render={
            <aside
              id={NAVIGATION_ID}
              className={cn('sticky top-0 grid h-dvh shrink-0 border-r border-border', navigationWidth === 'wide' ? 'w-56 p-3' : 'w-20 px-2 py-3 text-center')}
            />
          }
        >
          {navigation}
        </Surface>
      )}
      {/* On a phone the column keeps the room of the bottom bar free, so the end of the page and the footer stay above it. */}
      <div className={cn('flex min-w-0 flex-1 flex-col', phone && 'pb-16')}>
        {/* On a phone every control of the top bar is a 44 px touch target, whatever the pointer (lif-theme.css). */}
        <Surface
          level="shell"
          render={<header className="grid min-h-12 items-center border-b border-border px-3" data-pointer={phone ? 'coarse' : undefined} />}
        >
          {topNavigation}
        </Surface>
        <main className="flex-1 p-4">{main}</main>
        {footer}
      </div>
      {phone && <Surface level="shell" render={<div className="fixed inset-x-0 bottom-0 z-10 border-t border-border" />}>{bottomNavigation}</Surface>}
    </Surface>
  );
}
