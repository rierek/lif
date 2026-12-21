import { EllipsisVertical } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { ItemAction } from '@/lib/item-actions';

interface ItemMenuProps {
  /** The item title: the trigger is named "Actions for <title>". */
  title: string;
  /** The actions of the item (`itemActions` of src/lib/item-actions.ts). */
  actions: readonly ItemAction[];
  /** `small` fits a row (`--row-height` hit area); `default` fits a header. */
  size?: 'default' | 'small';
  /** The trigger is a tab stop (default). In a grid with a roving cursor, only on the cursor row. */
  tabbable?: boolean;
}

/** The kebab menu of one item: a framed icon button that opens the item's actions. */
export function ItemMenu({ title, actions, size = 'default', tabbable = true }: ItemMenuProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button ref={trigger} icon={EllipsisVertical} label={`Actions for ${title}`} appearance="outline" size={size} tabIndex={tabbable ? 0 : -1} />} />
      <DropdownMenuContent>
        {actions.map((action) => (
          <DropdownMenuItem key={action.id} glyph={action.glyph} appearance={action.appearance} disabled={action.disabled} onClick={() => action.run(trigger.current)}>
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
