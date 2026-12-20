import { List, Waypoints, type LucideIcon } from 'lucide-react';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { ITEMS_VIEWS, type ItemsView } from '@/lib/view-url';

// One place for the name and glyph of each view; a view added to ITEMS_VIEWS fails to compile until it is named here.
const VIEWS: Record<ItemsView, { label: string; icon: LucideIcon }> = {
  list: { label: 'List', icon: List },
  roadmap: { label: 'Roadmap', icon: Waypoints }
};
const OPTIONS = ITEMS_VIEWS.map((value) => ({ value, ...VIEWS[value] }));

/** The choice between the views of the items page (List, Roadmap), as an icon ToggleGroup in the toolbar. */
interface ViewSwitcherProps {
  /** The shown view. */
  value: ItemsView;
  /** Called with the view a person picks. */
  onValueChange: (view: ItemsView) => void;
}

export function ViewSwitcher({ value, onValueChange }: ViewSwitcherProps) {
  return <ToggleGroup label="View" options={OPTIONS} value={[value]} onValueChange={([next]) => onValueChange(next as ItemsView)} />;
}
