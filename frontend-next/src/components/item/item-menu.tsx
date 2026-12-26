import { Archive, ArchiveRestore, ArrowRightLeft, CircleCheckBig, CircleX, Copy, EllipsisVertical, Focus, PanelRightOpen, Pencil, Plus, Trash2, Waves } from 'lucide-react';
import { Fragment, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { ItemAction, ItemActionId } from '@/lib/interaction-core';

/** The glyph of each action; here, not in `interactions.ts`, so the list's first load carries no menu glyphs. */
const GLYPH = { 'item.open': PanelRightOpen, 'item.edit': Pencil, 'item.scope': Focus, 'item.show-in': Focus, 'go.waves': Waves, 'item.complete': CircleCheckBig, 'item.status': ArrowRightLeft, 'item.scrap': CircleX, 'item.create': Plus, 'item.archive': Archive, 'item.unarchive': ArchiveRestore, 'item.delete': Trash2, 'item.copy': Copy } satisfies Record<ItemActionId | 'item.show-in', unknown>;

interface ItemMenuProps {
  /** The item title: the trigger is named "Actions for <title>". */
  title: string;
  /** The actions of the item (`itemActions` of src/lib/interactions.ts). */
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
        {actions.map((action) => {
          const glyph = action.glyph ?? GLYPH[action.id as ItemActionId | 'item.show-in'];
          return action.items ? (
            <DropdownMenuSub key={action.id} glyph={glyph} label={action.label} disabled={action.disabled}>
              {action.items.map((entry) => (
                <Fragment key={entry.id}>
                  {entry.separated && <DropdownMenuSeparator />}
                  <DropdownMenuItem keyHint={entry.keys} disabled={entry.disabled} onClick={() => entry.run(trigger.current)}>
                    {entry.label}
                  </DropdownMenuItem>
                </Fragment>
              ))}
            </DropdownMenuSub>
          ) : (
            // "New child" names `c` for a screen reader and shows no hint: the key acts on the open item only.
            <DropdownMenuItem key={action.id} glyph={glyph} keys={action.id === 'item.create' ? 'c' : action.keys} keyHint={action.keys} appearance={action.appearance} disabled={action.disabled} onClick={() => action.run(trigger.current)}>
              {action.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
