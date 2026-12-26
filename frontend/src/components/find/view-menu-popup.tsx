import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { useEntryFocus } from '@/components/data-table/menu-trigger';
import { DropdownMenuCheckboxItem, DropdownMenuGroup, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub } from '@/components/ui/dropdown-menu';
import { focusMain } from '@/lib/use-return-focus';
import { ITEMS_VIEWS, type ItemsView } from '@/lib/view-url';
import { shownOf, VIEWS, type ViewMenuProps } from './view-menu';

/** The columns of a view as checks. */
export interface ViewColumns {
  /** In the shown order. `off` says why a check cannot change (the last shown column, a filter); a `dropped` column (the window left no room) does not count while hidden. */
  columns: readonly { id: string; title: string; shown: boolean; off?: string; dropped?: boolean }[];
  onShow: (id: string, shown: boolean) => void;
  /** "Reset columns": there while the order or the choice differs from the default. */
  onReset?: () => void;
}

/** An option of a view that is on or off. */
export interface ViewOption {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** An entry that does something to the shown view at once. */
export interface ViewAction {
  label: string;
  run: () => void;
  /** Why it is off; the entry shows it under its label. */
  disabled?: string;
}

type ViewMenuPopupProps = Pick<ViewMenuProps, 'view' | 'columns' | 'options' | 'actions'> & {
  /** What the button hands over (`useMenuTrigger`): open, the button, and which entry takes the focus. */
  popup: Omit<PopupProps, 'children' | 'align'>;
};

function Checks({ columns, onShow, onReset }: ViewColumns) {
  return (
    <>
      {columns.map(({ id, title, shown, off }) => (
        <DropdownMenuCheckboxItem key={id} checked={shown} disabled={off !== undefined} description={off} onCheckedChange={(on) => onShow(id, on)}>
          {title}
        </DropdownMenuCheckboxItem>
      ))}
      {onReset && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem stays onClick={onReset}>
            Reset columns
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

/**
 * The menu of ViewMenu, loaded on the first focus, hover or press of its button. A pick of a view closes it; checks and
 * "Reset columns" keep it open. With a view choice the columns are a submenu, "Columns 5 of 7"; alone they are the menu.
 */
export function ViewMenuPopup({ popup, view, columns, options = [], actions }: ViewMenuPopupProps) {
  const rest = options.length > 0 || columns !== undefined;
  const { finalFocus, onFocusEntry } = useEntryFocus(popup.trigger);
  /** The view changes under the menu: the focus goes to its cursor row, not back to the button. */
  const act = (run: () => void) => {
    run();
    onFocusEntry(() => {
      focusMain();
      return true;
    });
  };
  return (
    <MenuPopup {...popup} align="start" finalFocus={finalFocus}>
      {view && (
        <DropdownMenuRadioGroup
          label="View"
          value={view.value}
          onValueChange={(next) => {
            view.onChange(next as ItemsView);
            popup.onOpenChange(false);
          }}
        >
          {ITEMS_VIEWS.filter((each) => each !== 'waves' || view.offerWaves || view.value === 'waves').map((each) => (
            <DropdownMenuRadioItem key={each} value={each} glyph={VIEWS[each].icon}>
              {VIEWS[each].label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      )}
      {view && rest && <DropdownMenuSeparator />}
      {columns &&
        (view ? (
          <DropdownMenuSub label="Columns" detail={shownOf(columns)}>
            <Checks {...columns} />
          </DropdownMenuSub>
        ) : (
          <DropdownMenuGroup label="Columns">
            <Checks {...columns} />
          </DropdownMenuGroup>
        ))}
      {options.map(({ label, checked, onChange }) => (
        <DropdownMenuCheckboxItem key={label} checked={checked} onCheckedChange={onChange}>
          {label}
        </DropdownMenuCheckboxItem>
      ))}
      {actions && <DropdownMenuSeparator />}
      {actions?.map(({ label, run, disabled }) => (
        <DropdownMenuItem key={label} disabled={disabled} onClick={() => act(run)}>
          {label}
        </DropdownMenuItem>
      ))}
    </MenuPopup>
  );
}
