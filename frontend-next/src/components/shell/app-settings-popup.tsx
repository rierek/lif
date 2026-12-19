import { THEME_CHOICES, useThemeChoice, writeThemeChoice, type ThemeChoice } from '@/components/theme-control/theme-store';
import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu';
import { THEME } from './theme';

const LABELS: Record<ThemeChoice, string> = { light: 'Light', dark: 'Dark', system: 'System' };

type AppSettingsPopupProps = {
  /** The open state, the trigger and the first focus, as `useMenuTrigger` hands them over (`popup`). */
  popup: Omit<PopupProps, 'align' | 'children'>;
  /** Where the menu opens from its cog: `start` at the foot of the navigation column, `end` at the end of a bar. */
  align: 'start' | 'end';
};

/**
 * The menu of AppSettingsMenu, loaded on the first focus, hover or press of its cog (`useMenuTrigger`), so the Base UI menu
 * code stays out of the first load. The theme is the first entry; it only stores the choice (FEK `theme-store.ts`).
 */
export function AppSettingsPopup({ popup, align }: AppSettingsPopupProps) {
  const theme = useThemeChoice(THEME.storageKey);
  return (
    <MenuPopup {...popup} align={align}>
      <DropdownMenuRadioGroup label="Theme" value={theme} onValueChange={(next) => writeThemeChoice(next as ThemeChoice, THEME.storageKey)}>
        {THEME_CHOICES.map((choice) => (
          <DropdownMenuRadioItem key={choice} value={choice}>
            {LABELS[choice]}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </MenuPopup>
  );
}
