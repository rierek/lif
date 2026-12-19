import { Outlet } from '@tanstack/react-router';
import { AppShell } from '@/components/shell/app-shell';
import { BottomNavigation } from '@/components/shell/bottom-navigation';
import { NavigationRail } from '@/components/shell/navigation-rail';
import { PageFooter } from '@/components/shell/page-footer';
import { Sidebar } from '@/components/shell/sidebar';
import { THEME } from '@/components/shell/theme';
import { TopNavigation } from '@/components/shell/top-navigation';
import { useApplyTheme } from '@/components/theme-control/theme-store';
import { useBreakpoint } from '@/lib/breakpoints';

/** The root route: the app shell for the width of the window, the current page in its main area. */
export function Root() {
  useApplyTheme(THEME);
  const variant = useBreakpoint();
  return (
    <AppShell
      variant={variant}
      navigation={variant === 'desktop' ? <Sidebar /> : <NavigationRail />}
      topNavigation={<TopNavigation standalone={variant !== 'desktop'} />}
      main={<Outlet />}
      footer={<PageFooter />}
      bottomNavigation={<BottomNavigation />}
    />
  );
}
