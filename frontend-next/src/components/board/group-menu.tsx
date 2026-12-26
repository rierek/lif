import { ChevronDown, Rows3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Icon } from '@/components/ui/icon';
import type { LaneOption } from '@/lib/board';

/** The longest name of a group the button shows whole. */
const LONGEST = 12;

export interface GroupMenuProps {
  /** What the board is grouped by; `''`: nothing. */
  group: string;
  /** The values of "Group by", "None" first. */
  options: readonly { value: string; label: string }[];
  /** Called with the picked value of "Group by". */
  onGroup: (group: string) => void;
  /** The lanes of a grouped board with their counts, and the picked ones; none picked: all lanes. */
  lanes?: { options: readonly LaneOption[]; picked: readonly string[] };
  /** Called with the picked lanes; empty: all lanes. */
  onPick: (picked: string[]) => void;
  /** A phone: the icon alone, named by the text. */
  phone?: boolean;
}

/**
 * "Group: …" of the Board: what the lanes are, and which of them show. The first pick of a lane shows it alone, each further one adds
 * one; taking the last pick away shows all again.
 */
export function GroupMenu({ group, options, onGroup, lanes, onPick, phone = false }: GroupMenuProps) {
  const label = options.find((option) => option.value === group)?.label ?? 'None';
  const picked = lanes?.picked ?? [];
  const count = lanes && picked.length > 0 ? `, ${picked.length} of ${lanes.options.length}` : '';
  const name = `Group: ${label}${count}`;
  const cut = label.length > LONGEST;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          phone ? (
            <Button icon={Rows3} label={name} className="data-popup-open:bg-inset" />
          ) : (
            <Button label={cut ? name : undefined} className="data-popup-open:bg-inset">
              {cut ? `Group: ${label.slice(0, LONGEST)}…${count}` : name}
              <Icon glyph={ChevronDown} size="small" />
            </Button>
          )
        }
      />
      <DropdownMenuContent>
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
