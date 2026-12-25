import { ChevronDown, Flag, ListTodo, SquareKanban, Waves, type LucideIcon } from 'lucide-react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ITEMS_VIEWS, type ItemsView } from '@/lib/view-url';

// One place for the name and glyph of each view; a view added to ITEMS_VIEWS fails to compile until it is named here.
const VIEWS: Record<ItemsView, { label: string; icon: LucideIcon }> = {
  list: { label: 'List', icon: ListTodo },
  roadmap: { label: 'Roadmap', icon: Flag },
  board: { label: 'Board', icon: SquareKanban },
  waves: { label: 'Waves', icon: Waves }
};

// The menu loads on the first focus, hover or press of the button, with the Base UI menu code of the other menus, so the first load stays small.
const loadMenu = () => Promise.all([import('@/components/data-table/data-table-menus'), import('@/components/ui/dropdown-menu')]).then(([table, menu]) => ({ ...table, ...menu }));

/** The choice between the views of the items page (List, Roadmap, Board, Waves), as one labelled dropdown button in the toolbar. */
interface ViewSwitcherProps {
  /** The shown view. */
  value: ItemsView;
  /** Called with the view a person picks. */
  onValueChange: (view: ItemsView) => void;
  /** Waves shows the children of one item, so it is a choice only with a scope; the shown view is always listed. */
  offerWaves?: boolean;
}

export function ViewSwitcher({ value, onValueChange, offerWaves = false }: ViewSwitcherProps) {
  const { mod, props, popup } = useMenuTrigger(loadMenu);
  const current = VIEWS[value];
  return (
    <>
      {/* In a narrow toolbar (a phone) the name gives way; the glyph and the chevron stay, the name stays for the tooltip and the screen reader. */}
      <Button icon={current.icon} label={`View: ${current.label}`} className="data-popup-open:bg-inset @max-md:min-w-(--control-height) @max-md:gap-0.5 @max-md:px-1" {...props}>
        <span className="@max-md:sr-only">{current.label}</span>
        <Icon glyph={ChevronDown} size="small" />
      </Button>
      {mod && (
        <mod.MenuPopup {...popup} align="start">
          <mod.DropdownMenuRadioGroup
            label="View"
            value={value}
            onValueChange={(next) => {
              onValueChange(next as ItemsView);
              popup.onOpenChange(false);
            }}
          >
            {ITEMS_VIEWS.filter((view) => view !== 'waves' || offerWaves || value === 'waves').map((view) => (
              <mod.DropdownMenuRadioItem key={view} value={view} glyph={VIEWS[view].icon}>
                {VIEWS[view].label}
              </mod.DropdownMenuRadioItem>
            ))}
          </mod.DropdownMenuRadioGroup>
        </mod.MenuPopup>
      )}
    </>
  );
}
