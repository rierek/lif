import { ChevronDown, Rows3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Icon } from '@/components/ui/icon';
import type { LaneOption } from '@/lib/board';

export interface LaneMenuProps {
  /** Every lane a person can pick, with its count of found cards. */
  options: readonly LaneOption[];
  /** The picked lanes; empty: all lanes. */
  picked: readonly string[];
  /** Called with the picked lanes; empty: all lanes. */
  onPick: (picked: string[]) => void;
  /** A phone: the icon alone, named by the text. */
  phone?: boolean;
}

/**
 * The "Lanes" button of a grouped Board: all lanes, or the picked ones. The first pick shows that lane alone, each further one adds
 * one; taking the last pick away shows all again.
 */
export function LaneMenu({ options, picked, onPick, phone = false }: LaneMenuProps) {
  const name = `Lanes: ${picked.length || options.length} of ${options.length}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          phone ? (
            <Button icon={Rows3} label={name} className="data-popup-open:bg-inset" />
          ) : (
            <Button className="data-popup-open:bg-inset">
              {name}
              <Icon glyph={ChevronDown} size="small" />
            </Button>
          )
        }
      />
      <DropdownMenuContent>
        <DropdownMenuCheckboxItem checked={picked.length === 0} onCheckedChange={() => onPick([])}>
          All lanes
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        {options.map(({ key, label, count }) => (
          <DropdownMenuCheckboxItem key={key} checked={picked.includes(key)} onCheckedChange={(on) => onPick(on ? [...picked, key] : picked.filter((each) => each !== key))}>
            {`${label} (${count})`}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
