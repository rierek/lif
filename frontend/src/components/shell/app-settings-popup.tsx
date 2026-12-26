import { useContext, useEffect } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Smartphone } from 'lucide-react';
import { THEME_CHOICES, useThemeChoice, writeThemeChoice, type ThemeChoice } from '@/components/theme-control/theme-store';
import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { DropdownMenuCheckboxItem, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { AppOverlaysContext } from '@/lib/app-overlays';
import { setSingleKeys, useSingleKeys } from '@/lib/single-keys';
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
 * code stays out of the first load. The theme is the first entry (FEK `theme-store.ts`), then the switches for coloured type icons and
 * for single-key shortcuts; they only store the choice. "Keys and legend" opens the help dialog.
 */
export function AppSettingsPopup({ popup, align }: AppSettingsPopupProps) {
  const router = useRouter();
  const theme = useThemeChoice(THEME.storageKey);
  const coloured = useColouredTypeIcons();
  const singleKeys = useSingleKeys();
  const { openHelp, preloadHelp } = useContext(AppOverlaysContext);
  useEffect(() => {
    if (popup.open) preloadHelp();
  }, [popup.open, preloadHelp]);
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
      <DropdownMenuCheckboxItem checked={singleKeys} onCheckedChange={setSingleKeys} description="Press one key, such as n or /, to act.">
        Single-key shortcuts
      </DropdownMenuCheckboxItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem glyph={Smartphone} onClick={() => void router.navigate({ to: '/devices' })}>
        Devices
      </DropdownMenuItem>
      {/* After the menu is gone and the cog has the focus back: the dialog returns it there. */}
      <DropdownMenuItem keys="?" keyHint={singleKeys ? '?' : undefined} onClick={() => setTimeout(openHelp, 50)}>
        Keys and legend
      </DropdownMenuItem>
    </MenuPopup>
  );
}
