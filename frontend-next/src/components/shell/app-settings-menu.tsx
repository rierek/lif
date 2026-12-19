import { Settings } from 'lucide-react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';

// The menu loads on the first focus, hover or press of the cog and shares the Base UI menu code with the table menus.
const loadPopup = () => import('./app-settings-popup');

type AppSettingsMenuProps = {
  /** Where the menu opens from its cog: `start` at the foot of the navigation column, `end` (default) at the end of a bar. */
  align?: 'start' | 'end';
};

/**
 * The one settings entry of the app: a cog named "App settings" that opens a menu. Its first entry is the theme (light, dark
 * or system); further settings join the same menu. It only stores the theme choice (FEK `theme-store.ts`); the shell applies it.
 */
export function AppSettingsMenu({ align = 'end' }: AppSettingsMenuProps) {
  const { mod, props, popup } = useMenuTrigger(loadPopup);
  return (
    <>
      <Button icon={Settings} label="App settings" {...props} />
      {mod && <mod.AppSettingsPopup popup={popup} align={align} />}
    </>
  );
}
