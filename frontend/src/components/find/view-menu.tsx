import { ChevronDown, Flag, ListTodo, SquareKanban, Waves, type LucideIcon } from 'lucide-react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import type { ItemsView } from '@/lib/view-url';
import type { ViewAction, ViewColumns, ViewOption } from './view-menu-popup';

// One place for the name and glyph of each view; a view added to ITEMS_VIEWS fails to compile until it is named here.
export const VIEWS: Record<ItemsView, { label: string; icon: LucideIcon }> = {
  list: { label: 'List', icon: ListTodo },
  roadmap: { label: 'Roadmap', icon: Flag },
  board: { label: 'Board', icon: SquareKanban },
  waves: { label: 'Waves', icon: Waves }
};

/**
 * The checks of "Columns" from the columns of a view in their shown order: `off` says why one cannot change, and the last shown one
 * cannot be unchecked.
 */
export function columnsOf(
  columns: readonly { id: string; title: string }[],
  shown: (id: string) => boolean,
  off: (id: string) => string | undefined,
  onShow: ViewColumns['onShow'],
  onReset: ViewColumns['onReset'],
  dropped: (id: string) => boolean = () => false
): ViewColumns {
  const last = columns.filter(({ id }) => shown(id)).length < 2;
  return {
    columns: columns.map(({ id, title }) => ({ id, title, shown: shown(id), off: off(id) ?? (last && shown(id) ? 'The last column stays.' : undefined), dropped: dropped(id) })),
    onShow,
    onReset
  };
}

/** "5 of 7": the shown columns of those that count. */
export const shownOf = ({ columns }: ViewColumns) => `${columns.filter((column) => column.shown).length} of ${columns.filter((column) => column.shown || !column.dropped).length}`;

// The menu loads on the first focus, hover or press of the button, with the Base UI menu code of the other menus, so the first load stays small.
const loadPopup = () => import('./view-menu-popup');

export interface ViewMenuProps {
  /** The shown view and the choice of another; none where there is one view (the archive): the button is then "Columns". */
  view?: {
    value: ItemsView;
    onChange: (view: ItemsView) => void;
    /** Waves shows the children of one item, so it is a choice only with a scope; the shown view is always listed. */
    offerWaves?: boolean;
  };
  /** The columns of the view, checked while shown: "Columns 5 of 7"; without a view choice they are the menu. */
  columns?: ViewColumns;
  /** The options of the view, each on or off (Roadmap: Hide done, Fold completed runs, Progress). */
  options?: readonly ViewOption[];
  /** What is done to the shown view at once (Roadmap: Expand all, Collapse all); the focus goes to its cursor row. */
  actions?: readonly ViewAction[];
  /** The button says how many columns show, "5 of 7 columns" (narrow: "5 of 7"), and opens the checks directly. */
  count?: boolean;
  /** Told when the menu opens and when it closes. */
  onOpenChange?: (open: boolean) => void;
}

/** The button of the shown view, "Board ⌄": the views, the columns of the view and its options in one menu. */
export function ViewMenu({ view, columns, options, actions, count = false, onOpenChange }: ViewMenuProps) {
  const { mod, props, popup } = useMenuTrigger(loadPopup, onOpenChange);
  const current = !count && view ? VIEWS[view.value] : undefined;
  return (
    <>
      {current ? (
        // In a narrow toolbar (a phone) the name gives way; the glyph and the chevron stay, the name stays for the tooltip and the screen reader.
        <Button data-view-button="" icon={current.icon} label={`View: ${current.label}`} className="data-popup-open:bg-inset @max-md:min-w-(--control-height) @max-md:gap-0.5 @max-md:px-1" {...props}>
          <span className="@max-md:sr-only">{current.label}</span>
          <Icon glyph={ChevronDown} size="small" />
        </Button>
      ) : (
        <Button className="data-popup-open:bg-inset @max-md:gap-0.5 @max-md:px-1" {...props}>
          {count && columns ? (
            <>
              {shownOf(columns)}
              <span className="@max-md:sr-only"> columns</span>
            </>
          ) : (
            'Columns'
          )}
          <Icon glyph={ChevronDown} size="small" />
        </Button>
      )}
      {mod && <mod.ViewMenuPopup popup={popup} view={count ? undefined : view} columns={columns} options={options} actions={actions} />}
    </>
  );
}
