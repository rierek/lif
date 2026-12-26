import { useRouter } from '@tanstack/react-router';
import { Smartphone } from 'lucide-react';
import { THEME_CHOICES, useThemeChoice, writeThemeChoice, type ThemeChoice } from '@/components/theme-control/theme-store';
import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { DropdownMenuCheckboxItem, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { setColouredTypeIcons, useColouredTypeIcons } from '@/lib/use-coloured-type-icons';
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
 * code stays out of the first load. The theme is the first entry (FEK `theme-store.ts`), the switch for coloured type icons the second; both only store the choice.
 */
export function AppSettingsPopup({ popup, align }: AppSettingsPopupProps) {
  const router = useRouter();
  const theme = useThemeChoice(THEME.storageKey);
  const coloured = useColouredTypeIcons();
  return (
    <MenuPopup {...popup} align={align}>
      <DropdownMenuRadioGroup label="Theme" value={theme} onValueChange={(next) => writeThemeChoice(next as ThemeChoice, THEME.storageKey)}>
        {THEME_CHOICES.map((choice) => (
          <DropdownMenuRadioItem key={choice} value={choice}>
            {LABELS[choice]}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuCheckboxItem checked={coloured} onCheckedChange={setColouredTypeIcons}>
        Coloured type icons
      </DropdownMenuCheckboxItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem glyph={Smartphone} onClick={() => void router.navigate({ to: '/devices' })}>
        Devices
      </DropdownMenuItem>
    </MenuPopup>
  );
}
