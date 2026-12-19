import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { AppSettingsMenu } from './app-settings-menu';
import { DESTINATIONS } from './destinations';
import { NavigationList } from './navigation-list';
import { NavigationToggle } from './navigation-toggle';

type SidebarProps = {
  /** The toggle at the top: the shell collapses the sidebar to the NavigationRail. */
  onToggle: () => void;
  /** The toggle takes the focus when it mounts (after the person expanded the rail). */
  focusToggle?: boolean;
};

/** The wide navigation: the brand and the toggle at the top, the places below, the app settings at the foot. */
export function Sidebar({ onToggle, focusToggle }: SidebarProps) {
  return (
    <Stack justify="between" gap={4} data-testid="sidebar">
      <Stack gap={4}>
        <Stack direction="row" justify="between" align="center">
          <Text variant="heading">lif</Text>
          <NavigationToggle expanded onToggle={onToggle} autoFocus={focusToggle} />
        </Stack>
        <NavigationList density="row" destinations={DESTINATIONS} />
      </Stack>
      <Stack align="start">
        <AppSettingsMenu align="start" />
      </Stack>
    </Stack>
  );
}
