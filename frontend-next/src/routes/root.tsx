import { Outlet } from '@tanstack/react-router';
import { Suspense, useMemo, useState } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { BottomNavigation } from '@/components/shell/bottom-navigation';
import { DESTINATIONS } from '@/components/shell/destinations';
import { PageFooter } from '@/components/shell/page-footer';
import { Sidebar } from '@/components/shell/sidebar';
import { THEME } from '@/components/shell/theme';
import { TopNavigation } from '@/components/shell/top-navigation';
import { useApplyTheme } from '@/components/theme-control/theme-store';
import { AppOverlaysContext, type AppOverlays } from '@/lib/app-overlays';
import { useBreakpoint } from '@/lib/breakpoints';
import { lazyPart } from '@/lib/lazy-part';
import { useNavigationCollapsed } from '@/lib/use-navigation-collapsed';
import { dialogOpen, useShortcuts } from '@/lib/use-shortcuts';

// The help dialog (Base UI Dialog, about 24 kB gzip) loads on the first focus, hover or press of a Help button, or on `?`.
const loadHelp = () => import('@/components/shell/help-dialog');
const HelpDialog = lazyPart(() => loadHelp().then((m) => m.HelpDialog));

/**
 * The root route: the app shell for the width of the window, the current page in its main area. On a desktop and a tablet the
 * navigation is the Sidebar, expanded or collapsed (by width until the person chooses); a phone has the bottom bar once there
 * is more than one place to go to.
 */
export function Root() {
  useApplyTheme(THEME);
  const variant = useBreakpoint();
  const navigation = useNavigationCollapsed(variant);
  // `asked` keeps the dialog mounted after the first opening, so that it can animate out and give the focus back.
  const [help, setHelp] = useState<'no' | 'open' | 'closed'>('no');
  const overlays = useMemo<AppOverlays>(() => ({ openHelp: () => setHelp('open'), preloadHelp: () => void loadHelp() }), []);
  useShortcuts({ 'app.help': () => !dialogOpen() && overlays.openHelp() });
  return (
    <AppShell
      variant={variant}
      navigation={<Sidebar collapsed={navigation.collapsed} onToggle={navigation.toggle} />}
      topNavigation={<TopNavigation standalone={variant === 'phone'} />}
      main={
        <AppOverlaysContext value={overlays}>
          <Outlet />
        </AppOverlaysContext>
      }
      footer={<PageFooter />}
      bottomNavigation={DESTINATIONS.length > 1 && <BottomNavigation />}
      overlays={
        help !== 'no' && (
          <Suspense fallback={null}>
            <HelpDialog open={help === 'open'} onOpenChange={(open) => setHelp(open ? 'open' : 'closed')} trigger={false} />
          </Suspense>
        )
      }
    />
  );
}
