import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import type { Column, TableView } from '@/components/data-table/data-table-model';
import { withHidden } from '@/components/data-table/data-table-view-edits';
import { DropdownMenuCheckboxItem, DropdownMenuGroup, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';

/** The columns of a table view and which of them show. */
export type ViewColumns = {
  /** The columns the table can show. */
  columns: readonly Pick<Column<unknown>, 'id' | 'title'>[];
  /** The table view: its `hidden` ids are the columns that do not show. */
  view: TableView;
  /** Called with the next view when a column is shown or hidden. */
  onView: (view: TableView) => void;
};

/** One setting of the view that is on or off. */
export type ViewOption = {
  /** What it does when on (`Hide done`). */
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
};

type ViewSettingsPopupProps = {
  /** The open state, the trigger and the first focus, as `useMenuTrigger` hands them over (`popup`). */
  popup: Omit<PopupProps, 'align' | 'children'>;
  /** The "Columns" group; leave it out for a view that is no table. */
  columns?: ViewColumns;
  /** The "Options" group. */
  options?: readonly ViewOption[];
};

/**
 * The menu of ViewSettingsMenu, loaded on the first focus, hover or press of its cog (`useMenuTrigger`), so the Base UI menu
 * code stays out of the first load. A group "Columns" (the last visible column stays), a separator, a group "Options".
 */
export function ViewSettingsPopup({ popup, columns, options }: ViewSettingsPopupProps) {
  const visible = columns?.columns.filter((c) => !columns.view.hidden.includes(c.id)).length ?? 0;
  const hasOptions = options !== undefined && options.length > 0;
  return (
    <MenuPopup {...popup} align="end">
      {columns && (
        <DropdownMenuGroup label="Columns">
          {columns.columns.map((c) => {
            const shown = !columns.view.hidden.includes(c.id);
            return (
              <DropdownMenuCheckboxItem key={c.id} checked={shown} disabled={shown && visible < 2} onCheckedChange={(on) => columns.onView(withHidden(columns.view, c.id, !on))}>
                {c.title}
              </DropdownMenuCheckboxItem>
            );
          })}
        </DropdownMenuGroup>
      )}
      {columns && hasOptions && <DropdownMenuSeparator />}
      {hasOptions && (
        <DropdownMenuGroup label="Options">
          {options.map((o) => (
            <DropdownMenuCheckboxItem key={o.label} checked={o.checked} onCheckedChange={o.onChange}>
              {o.label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      )}
    </MenuPopup>
  );
}
