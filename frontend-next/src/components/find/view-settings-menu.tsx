import { Settings } from 'lucide-react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import type { ViewChoice, ViewColumns, ViewOption } from './view-settings-popup';

// The menu loads on the first focus, hover or press of the cog and shares the Base UI menu code with the table menus.
const loadPopup = () => import('./view-settings-popup');

type ViewSettingsMenuProps = {
  /** A setting with one value of several (the Board's "Group by"): the first group. */
  choice?: ViewChoice;
  /** The columns of a view with their visibility: the "Columns" group. Leave it out for a view without columns to hide. */
  columns?: ViewColumns;
  /** The options of the view, each on or off (Roadmap: Hide done, Fold completed runs): the "Options" group. */
  options?: readonly ViewOption[];
  /** A trigger that says its state in words in place of the cog ("3 of 5 columns"); it opens the same menu. */
  text?: string;
};

/**
 * The one settings entry of a view: a cog named "View settings" that opens a menu with everything that tunes the current view,
 * the columns of a table and the options of the view, in groups. Its name differs from the app cog ("App settings").
 */
export function ViewSettingsMenu({ choice, columns, options, text }: ViewSettingsMenuProps) {
  const { mod, props, popup } = useMenuTrigger(loadPopup);
  return (
    <>
      {text ? <Button {...props}>{text}</Button> : <Button icon={Settings} label="View settings" {...props} />}
      {mod && <mod.ViewSettingsPopup popup={popup} choice={choice} columns={columns} options={options} />}
    </>
  );
}
