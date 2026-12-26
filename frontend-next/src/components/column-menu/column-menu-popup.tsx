import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';

/** An entry of the menu that does something of its own for the column (the Board: "Show all in the list", "Archive all 12"). */
export interface ColumnAction {
  label: string;
  /** Why it is off; `true`: off and the label says why. */
  off?: string | true;
  /** `opener` is the head: a dialog that follows returns the focus there. */
  run: (opener: HTMLElement | null) => void;
}

/** What the menu of one column offers. A group without entries is left out. */
export interface ColumnEntries {
  actions?: readonly ColumnAction[];
  /** "Move left" and "Move right"; a direction without a function is off (the end of the columns). */
  move?: { left?: () => void; right?: () => void };
  /** "Hide column"; `off` says why it cannot. */
  hide?: { run: () => void; off?: string };
}

type ColumnMenuPopupProps = {
  /** What the head of the column hands over (`useMenuTrigger`): open, the head, and which entry takes the focus. */
  popup: Omit<PopupProps, 'children' | 'align'>;
  /** The entries of the menu, asked for while it is open. */
  entries: () => ColumnEntries;
};

/** The entries, in their own component: a closed menu asks for none. */
function Entries({ entries, opener }: { entries: () => ColumnEntries; opener: PopupProps['trigger'] }) {
  const { actions = [], move, hide } = entries();
  const groups = [
    actions.length > 0 &&
      actions.map(({ label, off, run }) => (
        <DropdownMenuItem key={label} disabled={off} onClick={() => run(opener.current)}>
          {label}
        </DropdownMenuItem>
      )),
    (move || hide) && [
      move && (
        <DropdownMenuItem key="left" disabled={move.left ? undefined : true} onClick={() => move.left?.()}>
          Move left
        </DropdownMenuItem>
      ),
      move && (
        <DropdownMenuItem key="right" disabled={move.right ? undefined : true} onClick={() => move.right?.()}>
          Move right
        </DropdownMenuItem>
      ),
      hide && (
        <DropdownMenuItem key="hide" disabled={hide.off} onClick={hide.run}>
          Hide column
        </DropdownMenuItem>
      )
    ]
  ].filter(Boolean);
  return groups.map((group, at) => (
    <div key={at} role="none">
      {at > 0 && <DropdownMenuSeparator />}
      {group}
    </div>
  ));
}

/** The menu of ColumnMenu, loaded on the first focus, hover or press of its head (`useMenuTrigger`). */
export function ColumnMenuPopup({ popup, entries }: ColumnMenuPopupProps) {
  return (
    <MenuPopup {...popup} align="start">
      <Entries entries={entries} opener={popup.trigger} />
    </MenuPopup>
  );
}
