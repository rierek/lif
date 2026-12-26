import { ChevronDown, Rows3 } from 'lucide-react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import type { LaneOption } from '@/lib/board';

// The menu loads on the first focus, hover or press of the button, as the view menu beside it: the button shows at once.
const loadPopup = () => import('./group-menu-popup');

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
  /** A phone: the icon and a chevron, named by the text. */
  phone?: boolean;
}

/**
 * "Group: …" of the Board: what the lanes are, and which of them show. The first pick of a lane shows it alone, each further one adds
 * one; taking the last pick away shows all again.
 */
export function GroupMenu({ group, options, onGroup, lanes, onPick, phone = false }: GroupMenuProps) {
  const { mod, props, popup } = useMenuTrigger(loadPopup);
  // Before the board has said what it can be grouped by, the value itself names the group.
  const label = options.length ? (options.find((option) => option.value === group)?.label ?? 'None') : group.charAt(0).toUpperCase() + group.slice(1) || 'None';
  const count = lanes && lanes.picked.length > 0 ? `, ${lanes.picked.length} of ${lanes.options.length}` : '';
  const name = `Group: ${label}${count}`;
  const cut = label.length > LONGEST;
  return (
    <>
      {phone ? (
        <Button icon={Rows3} label={name} className="min-w-(--control-height) gap-0.5 px-1 data-popup-open:bg-inset" {...props}>
          <Icon glyph={ChevronDown} size="small" />
        </Button>
      ) : (
        <Button label={cut ? name : undefined} className="data-popup-open:bg-inset" {...props}>
          {cut ? `Group: ${label.slice(0, LONGEST)}…${count}` : name}
          <Icon glyph={ChevronDown} size="small" />
        </Button>
      )}
      {mod && <mod.GroupMenuPopup popup={popup} group={group} options={options} onGroup={onGroup} lanes={lanes} onPick={onPick} />}
    </>
  );
}
