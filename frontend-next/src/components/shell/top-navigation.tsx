import { ConnectionIndicator } from '@/components/connection-indicator';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { ThemeSwitcher } from './theme-switcher';

type TopNavigationProps = {
  /** No sidebar beside it (tablet, phone): the bar carries the brand and the theme choice itself. */
  standalone?: boolean;
};

/** The bar above the page: the state of the live connection, and without a sidebar also the brand and the theme choice. */
export function TopNavigation({ standalone = false }: TopNavigationProps) {
  return (
    <Stack direction="row" align="center" gap={2}>
      {standalone && <Text variant="heading">lif</Text>}
      <ConnectionIndicator />
      {standalone && <ThemeSwitcher />}
    </Stack>
  );
}
