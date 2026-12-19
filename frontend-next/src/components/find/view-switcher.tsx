import { List, ListTree } from 'lucide-react';
import { ToggleGroup } from '@/components/ui/toggle-group';

export type ItemView = 'list' | 'tree';

const OPTIONS = [
  { value: 'list', label: 'List', icon: List },
  { value: 'tree', label: 'Tree', icon: ListTree }
];

/** The choice between the list and the tree of items, as an icon ToggleGroup at the end of the toolbar. */
export function ViewSwitcher({ value, onValueChange }: { value: ItemView; onValueChange: (view: ItemView) => void }) {
  return <ToggleGroup label="View" options={OPTIONS} value={[value]} onValueChange={([next]) => onValueChange(next as ItemView)} />;
}
