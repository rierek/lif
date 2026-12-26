import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { DropdownMenuCheckboxItem, DropdownMenuGroup, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import type { GroupMenuProps } from './group-menu';

type GroupMenuPopupProps = Pick<GroupMenuProps, 'group' | 'options' | 'onGroup' | 'lanes' | 'onPick'> & {
  /** What the button hands over (`useMenuTrigger`): open, the button, and which entry takes the focus. */
  popup: Omit<PopupProps, 'children' | 'align'>;
};

/** The menu of GroupMenu, loaded on the first focus, hover or press of its button. Picks keep it open. */
export function GroupMenuPopup({ popup, group, options, onGroup, lanes, onPick }: GroupMenuPopupProps) {
  const picked = lanes?.picked ?? [];
  return (
    <MenuPopup {...popup} align="end">
      <DropdownMenuRadioGroup label="Group by" value={group} onValueChange={onGroup}>
        {options.map((option) => (
          <DropdownMenuRadioItem key={option.value} value={option.value}>
            {option.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      {lanes && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup label="Lanes">
            <DropdownMenuCheckboxItem checked={picked.length === 0} onCheckedChange={() => onPick([])}>
              All lanes
            </DropdownMenuCheckboxItem>
            {lanes.options.map((lane) => (
              <DropdownMenuCheckboxItem key={lane.key} checked={picked.includes(lane.key)} onCheckedChange={(on) => onPick(on ? [...picked, lane.key] : picked.filter((each) => each !== lane.key))}>
                {`${lane.label} (${lane.count})`}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
        </>
      )}
    </MenuPopup>
  );
}
