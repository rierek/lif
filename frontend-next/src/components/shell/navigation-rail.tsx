import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { AppSettingsMenu } from './app-settings-menu';
import { DESTINATIONS } from './destinations';
import { NavigationList } from './navigation-list';
import { NavigationToggle } from './navigation-toggle';

type NavigationRailProps = {
  /** The toggle at the top: the shell expands the rail to the Sidebar. */
  onToggle: () => void;
  /** The toggle takes the focus when it mounts (after the person collapsed the sidebar). */
  focusToggle?: boolean;
};

/** The narrow navigation: the brand and the toggle at the top, the places as glyphs with small names, the app settings at the foot. */
export function NavigationRail({ onToggle, focusToggle }: NavigationRailProps) {
  return (
    <Stack justify="between" gap={4} data-testid="navigation-rail">
      <Stack gap={4}>
        <Stack gap={2} align="center">
          <Text variant="heading">lif</Text>
          <NavigationToggle expanded={false} onToggle={onToggle} autoFocus={focusToggle} />
        </Stack>
        <NavigationList density="rail" destinations={DESTINATIONS} />
      </Stack>
      <Stack align="center">
        <AppSettingsMenu align="start" />
      </Stack>
    </Stack>
  );
}
