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
import { useNavigationCollapsed } from '@/lib/use-navigation-collapsed';

/**
 * The root route: the app shell for the width of the window, the current page in its main area. On a desktop and a tablet the
 * navigation is the Sidebar or, collapsed, the NavigationRail (by width until the person chooses); a phone has the bottom bar.
 */
export function Root() {
  useApplyTheme(THEME);
  const variant = useBreakpoint();
  const navigation = useNavigationCollapsed(variant);
  return (
    <AppShell
      variant={variant}
      navigation={
        navigation.collapsed ? (
          <NavigationRail onToggle={navigation.toggle} focusToggle={navigation.toggled} />
        ) : (
          <Sidebar onToggle={navigation.toggle} focusToggle={navigation.toggled} />
        )
      }
      navigationWidth={navigation.collapsed ? 'narrow' : 'wide'}
      topNavigation={<TopNavigation standalone={variant === 'phone'} />}
      main={<Outlet />}
      footer={<PageFooter />}
      bottomNavigation={<BottomNavigation />}
    />
  );
}
