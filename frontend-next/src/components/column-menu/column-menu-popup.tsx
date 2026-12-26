import { useRef } from 'react';
import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { MAX_SORT, type Column, type TableView } from '@/components/data-table/data-table-model';
import { withSortOnly, withSortThen } from '@/components/data-table/data-table-view-edits';
import { checkedOf } from '@/components/data-view-toolbar/data-view-toolbar-model';
import { fieldValues, withChecked } from '@/components/data-view-toolbar/data-view-toolbar-popover-model';
import type { DataViewState } from '@/components/data-view/data-view';
import { DropdownMenuCheckboxItem, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub } from '@/components/ui/dropdown-menu';

/** An entry of the menu that does something of its own for the column (the Board: "Show all in the list", "Archive all 12"). */
export interface ColumnAction {
  label: string;
  /** Why it is off; `true`: off and the label says why. */
  off?: string | true;
  /** `opener` is the head: a dialog that follows returns the focus there. */
  run?: (opener: HTMLElement | null) => void;
  /**
   * Instead of `run`, for an entry that moves the focus elsewhere: it runs once the menu has closed (before that the menu holds the
   * focus and takes it back). `false`: it moved nothing, so the head takes the focus.
   */
  focus?: () => boolean;
}

/** The "Filter" of a column: the values of one field as the Filter button of the toolbar counts and checks them. */
export interface ColumnFilter {
  /** The rows the toolbar counts, and its fields. */
  rows: readonly any[];
  columns: readonly Column<any>[];
  state: DataViewState;
  id: string;
  onChange: (state: DataViewState) => void;
}

/** What the menu of one column offers. A group without entries is left out. */
export interface ColumnEntries {
  actions?: readonly ColumnAction[];
  /** "Sort": the sort of `view` by the column `id`. */
  sort?: { view: TableView; id: string; onView: (view: TableView) => void };
  filter?: ColumnFilter;
  /** "Move left" and "Move right"; a direction without a function is off (the end of the columns). */
  move?: { left?: () => void; right?: () => void };
  /** "Hide column", or `label`; `off` says why it cannot. */
  hide?: { label?: string; run: () => void; off?: string };
}

type ColumnMenuPopupProps = {
  /** What the head of the column hands over (`useMenuTrigger`): open, the head, and which entry takes the focus. */
  popup: Omit<PopupProps, 'children' | 'align'>;
  /** The entries of the menu, asked for while it is open. */
  entries: () => ColumnEntries;
};

function Sort({ view, id, onView }: NonNullable<ColumnEntries['sort']>) {
  const key = view.sort.find((each) => each.id === id);
  // The radio shows a direction only when this column is the sole key; as one of several keys it has none, so a pick always applies.
  const direction = key && view.sort.length === 1 ? (key.desc ? 'desc' : 'asc') : '';
  return (
    <>
      <DropdownMenuRadioGroup label="Sort" value={direction} onValueChange={(next) => onView(withSortOnly(view, id, next === 'desc'))}>
        <DropdownMenuRadioItem value="asc">Ascending</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="desc">Descending</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuItem disabled={!key && view.sort.length >= MAX_SORT ? `At most ${MAX_SORT} sort keys.` : undefined} onClick={() => onView(withSortThen(view, id))}>
        Then sort by this column
      </DropdownMenuItem>
      {key && <DropdownMenuItem onClick={() => onView(withSortOnly(view, id, null))}>Remove sort</DropdownMenuItem>}
    </>
  );
}

/** "Filter 3 of 7": "All", then each value with its count and a check. The menu stays open on a pick. */
function Filter({ rows, columns, state, id, onChange }: ColumnFilter) {
  // The toolbar offers a filter whether the table shows the column or not; the values count the same way here.
  const values = fieldValues(rows, { ...state, hidden: [] }, columns, id, true);
  const domain = values.map(({ value }) => value);
  const checked = checkedOf(state.facets[id], domain);
  const all = checked.length === domain.length;
  const set = (next: string[]) => onChange(withChecked(state, id, domain, next));
  return (
    <DropdownMenuSub label="Filter" detail={`${checked.length} of ${domain.length}`}>
      <DropdownMenuCheckboxItem checked={all} onCheckedChange={() => set(all ? [] : domain)}>
        All
      </DropdownMenuCheckboxItem>
      {values.map(({ value, count }) => (
        <DropdownMenuCheckboxItem key={value} checked={checked.includes(value)} detail={String(count)} onCheckedChange={(on) => set(on ? [...checked, value] : checked.filter((each) => each !== value))}>
          {value === '' ? 'No value' : value}
        </DropdownMenuCheckboxItem>
      ))}
    </DropdownMenuSub>
  );
}

/** The entries, in their own component: a closed menu asks for none. */
function Entries({ entries, opener, onFocusEntry }: { entries: () => ColumnEntries; opener: PopupProps['trigger']; onFocusEntry: (focus: () => boolean) => void }) {
  const { actions = [], sort, filter, move, hide } = entries();
  const groups = [
    sort && <Sort {...sort} />,
    actions.length > 0 &&
      actions.map(({ label, off, run, focus }) => (
        <DropdownMenuItem key={label} disabled={off} onClick={() => (focus ? onFocusEntry(focus) : run?.(opener.current))}>
          {label}
        </DropdownMenuItem>
      )),
    filter && <Filter {...filter} />,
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
          {hide.label ?? 'Hide column'}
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
  const focus = useRef<() => boolean>(undefined);
  const finalFocus = () => {
    const entry = focus.current;
    if (!entry) return popup.trigger.current;
    focus.current = undefined;
    // Asked while React takes the menu out, when it drops events, a click among them: the entry runs right after.
    queueMicrotask(() => entry() || popup.trigger.current?.focus());
    return false;
  };
  return (
    <MenuPopup {...popup} align="start" finalFocus={finalFocus}>
      <Entries entries={entries} opener={popup.trigger} onFocusEntry={(entry) => (focus.current = entry)} />
    </MenuPopup>
  );
}
