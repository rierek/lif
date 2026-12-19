import { Settings } from 'lucide-react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import type { ViewColumns, ViewOption } from './view-settings-popup';

// The menu loads on the first focus, hover or press of the cog and shares the Base UI menu code with the table menus.
const loadPopup = () => import('./view-settings-popup');

type ViewSettingsMenuProps = {
  /** The columns of a table view with their visibility: the "Columns" group. Leave it out for a view that is no table. */
  columns?: ViewColumns;
  /** The options of the view, each on or off (Roadmap: Hide done, Fold completed runs): the "Options" group. */
  options?: readonly ViewOption[];
};

/**
 * The one settings entry of a view: a cog named "View settings" that opens a menu with everything that tunes the current view,
 * the columns of a table and the options of the view, in groups. Its name differs from the app cog ("App settings").
 */
export function ViewSettingsMenu({ columns, options }: ViewSettingsMenuProps) {
  const { mod, props, popup } = useMenuTrigger(loadPopup);
  return (
    <>
      <Button icon={Settings} label="View settings" {...props} />
      {mod && <mod.ViewSettingsPopup popup={popup} columns={columns} options={options} />}
    </>
  );
}
