import { Menu } from '@base-ui/react/menu';
import { Check, GROUP_LABEL, ITEM, MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { withHidden, type Column, type TableView } from '@/components/data-table/data-table-model';
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu';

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

function Item({ checked, disabled, onChange, children }: { checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; children: string }) {
  return (
    <Menu.CheckboxItem checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(on)} className={ITEM}>
      <span className="grid size-4 place-items-center">
        <Menu.CheckboxItemIndicator>
          <Check />
        </Menu.CheckboxItemIndicator>
      </span>
      {children}
    </Menu.CheckboxItem>
  );
}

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
        <Menu.Group>
          <Menu.GroupLabel className={GROUP_LABEL}>Columns</Menu.GroupLabel>
          {columns.columns.map((c) => {
            const shown = !columns.view.hidden.includes(c.id);
            return (
              <Item key={c.id} checked={shown} disabled={shown && visible < 2} onChange={(on) => columns.onView(withHidden(columns.view, c.id, !on))}>
                {c.title}
              </Item>
            );
          })}
        </Menu.Group>
      )}
      {columns && hasOptions && <DropdownMenuSeparator />}
      {hasOptions && (
        <Menu.Group>
          <Menu.GroupLabel className={GROUP_LABEL}>Options</Menu.GroupLabel>
          {options.map((o) => (
            <Item key={o.label} checked={o.checked} onChange={o.onChange}>
              {o.label}
            </Item>
          ))}
        </Menu.Group>
      )}
    </MenuPopup>
  );
}
