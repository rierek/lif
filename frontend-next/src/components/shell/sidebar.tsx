import type { ReactNode } from 'react';
import { Text } from '@/components/ui/text';
import { useReport } from '@/lib/integrity-store';
import { AppSettingsMenu } from './app-settings-menu';
import { DESTINATIONS } from './destinations';
import { NavigationColumn } from './navigation-column';
import { NavigationList } from './navigation-list';
import { NavigationToggle } from './navigation-toggle';

type SidebarProps = {
  /** Glyphs only (56 px) or glyphs with names (256 px, default). The brand mark, the toggle, the glyphs and the cog keep their x and y; only the names fade in and out. */
  collapsed?: boolean;
  /** The toggle in the first row under the brand mark: the shell collapses or expands the Sidebar. */
  onToggle: () => void;
  /** The saved views, under the places. */
  views?: ReactNode;
};

/** The navigation beside the page: the brand mark and the toggle at the top, the places below, the app settings at the foot. */
export function Sidebar({ collapsed = false, onToggle, views }: SidebarProps) {
  const report = useReport();
  return (
    <NavigationColumn
      data-testid="sidebar"
      collapsed={collapsed}
      brand={
        <Text variant="heading" tone="brand">
          lif
        </Text>
      }
      foot={<AppSettingsMenu align="start" collapsed={collapsed} />}
    >
      <NavigationToggle expanded={!collapsed} onToggle={onToggle} />
      <NavigationList density="row" destinations={DESTINATIONS} collapsed={collapsed} errors={report?.issueCount} warnings={report?.warningCount} />
      {views}
    </NavigationColumn>
  );
}
