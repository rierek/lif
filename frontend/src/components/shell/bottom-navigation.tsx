import { useReport } from '@/lib/integrity-store';
import { DESTINATIONS } from './destinations';
import { NavigationList } from './navigation-list';

/** The navigation of a phone: the places as tabs across the bottom of the screen. */
export function BottomNavigation() {
  const report = useReport();
  return <NavigationList density="tab" destinations={DESTINATIONS} errors={report?.issueCount} warnings={report?.warningCount} data-testid="bottom-navigation" />;
}
