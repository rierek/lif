import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { DESTINATIONS } from './destinations';
import { NavigationList } from './navigation-list';
import { ThemeSwitcher } from './theme-switcher';

/** The navigation of a desktop: the brand and the places at the top, the theme choice at the foot. */
export function Sidebar() {
  return (
    <Stack justify="between" gap={4} data-testid="sidebar">
      <Stack gap={4}>
        <Text variant="heading">lif</Text>
        <NavigationList density="row" destinations={DESTINATIONS} />
      </Stack>
      <Stack align="start">
        <ThemeSwitcher />
      </Stack>
    </Stack>
  );
}
