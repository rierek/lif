import { Outlet } from '@tanstack/react-router';
import { Suspense } from 'react';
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
import { lazyPart } from '@/lib/lazy-part';
import { dropNotice, useNotices } from '@/lib/notices';
import { useNavigationCollapsed } from '@/lib/use-navigation-collapsed';

// The saved views load after the first paint, with their request.
const SavedViewSection = lazyPart(() => import('@/components/saved-views').then((m) => m.SavedViewSection));
const SavedViewMessage = lazyPart(() => import('@/components/saved-views').then((m) => m.SavedViewMessage));
const Toast = lazyPart(() => import('@/components/ui/toast').then((m) => m.Toast));

/**
 * The root route: the app shell for the width of the window, the current page in its main area. On a desktop and a tablet the
 * navigation is the Sidebar, expanded or collapsed (by width until the person chooses); a phone has the bottom bar once there
 * is more than one place to go to.
 */
export function Root() {
  useApplyTheme(THEME);
  const variant = useBreakpoint();
  const navigation = useNavigationCollapsed(variant);
  // The answers to what the person has left behind (`lib/notices`): each a message of its own, on whatever page is open.
  const notices = useNotices();
  return (
    <AppShell
      variant={variant}
      navigation={
        <Sidebar
          collapsed={navigation.collapsed}
          onToggle={navigation.toggle}
          views={
            <Suspense fallback={null}>
              <SavedViewSection collapsed={navigation.collapsed} />
            </Suspense>
          }
        />
      }
      topNavigation={<TopNavigation standalone={variant === 'phone'} />}
      main={
        <>
          <Outlet />
          <LoadFailedNotice />
          {/* Here, not beside the list: its ten seconds run on whatever page is open. */}
          <Suspense fallback={null}>
            <SavedViewMessage />
          </Suspense>
          {notices.map((notice) => (
            <Suspense key={notice.id} fallback={null}>
              <Toast message={notice.text} waits onDismiss={() => dropNotice(notice.id)} />
            </Suspense>
          ))}
        </>
      }
      footer={<PageFooter />}
      bottomNavigation={DESTINATIONS.length > 1 && <BottomNavigation />}
    />
  );
}
