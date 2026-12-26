import { ConnectionIndicator } from '@/components/connection-indicator';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { usePageStatus } from '@/lib/page-check';
import { AppSettingsMenu } from './app-settings-menu';
import { SearchBox, type SearchBoxProps } from './search-box';

type TopNavigationProps = {
  /** No navigation beside it (a phone): the bar carries the brand and the app settings itself. */
  standalone?: boolean;
} & Partial<SearchBoxProps>;

/** The bar above the page: the search box, the state of the live connection, and without a navigation column also the brand and the app settings. */
export function TopNavigation({ standalone = false, onFind = () => {}, onPreload }: TopNavigationProps) {
  // Signed out, the page notice says what there is to say.
  const { signedOut } = usePageStatus();
  return (
    <Stack direction="row" align="center" justify="between" gap={2}>
      {standalone && (
        <Text variant="heading" tone="brand">
          lif
        </Text>
      )}
      <SearchBox onFind={onFind} onPreload={onPreload} />
      {!signedOut && <ConnectionIndicator />}
      {standalone && <AppSettingsMenu />}
    </Stack>
  );
}
