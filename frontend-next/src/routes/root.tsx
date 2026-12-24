import { Outlet } from '@tanstack/react-router';
import { AppShell } from '@/components/shell/app-shell';
import { BottomNavigation } from '@/components/shell/bottom-navigation';
import { DESTINATIONS } from '@/components/shell/destinations';
import { PageFooter } from '@/components/shell/page-footer';
import { Sidebar } from '@/components/shell/sidebar';
import { THEME } from '@/components/shell/theme';
import { TopNavigation } from '@/components/shell/top-navigation';
import { useApplyTheme } from '@/components/theme-control/theme-store';
import { LoadFailedNotice } from '@/components/ui/load-failed';
import { useBreakpoint } from '@/lib/breakpoints';
import { useNavigationCollapsed } from '@/lib/use-navigation-collapsed';

/**
 * The root route: the app shell for the width of the window, the current page in its main area. On a desktop and a tablet the
 * navigation is the Sidebar, expanded or collapsed (by width until the person chooses); a phone has the bottom bar once there
 * is more than one place to go to.
 */
export function Root() {
  useApplyTheme(THEME);
  const variant = useBreakpoint();
  const navigation = useNavigationCollapsed(variant);
  return (
    <AppShell
      variant={variant}
      navigation={<Sidebar collapsed={navigation.collapsed} onToggle={navigation.toggle} />}
      topNavigation={<TopNavigation standalone={variant === 'phone'} />}
      main={
        <>
          <Outlet />
          <LoadFailedNotice />
        </>
      }
      footer={<PageFooter />}
      bottomNavigation={DESTINATIONS.length > 1 && <BottomNavigation />}
    />
  );
}
