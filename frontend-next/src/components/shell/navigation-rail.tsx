import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { DESTINATIONS } from './destinations';
import { NavigationList } from './navigation-list';

/** The navigation of a tablet: the brand and the places as glyphs with small names in a narrow column. */
export function NavigationRail() {
  return (
    <Stack gap={4} data-testid="navigation-rail">
      <Text variant="heading">lif</Text>
      <NavigationList density="rail" destinations={DESTINATIONS} />
    </Stack>
  );
}
