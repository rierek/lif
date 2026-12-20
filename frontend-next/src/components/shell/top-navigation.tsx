import { ConnectionIndicator } from '@/components/connection-indicator';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { AppSettingsMenu } from './app-settings-menu';

type TopNavigationProps = {
  /** No navigation beside it (a phone): the bar carries the brand and the app settings itself. */
  standalone?: boolean;
};

/** The bar above the page: the state of the live connection, and without a navigation column also the brand and the app settings. */
export function TopNavigation({ standalone = false }: TopNavigationProps) {
  return (
    <Stack direction="row" align="center" gap={2}>
      {standalone && (
        <Text variant="heading" tone="brand">
          lif
        </Text>
      )}
      <ConnectionIndicator />
      {standalone && <AppSettingsMenu />}
    </Stack>
  );
}
