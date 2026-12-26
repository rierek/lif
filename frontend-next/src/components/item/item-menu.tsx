import { Archive, ArchiveRestore, ArrowRightLeft, CircleCheckBig, CircleX, Copy, EllipsisVertical, Focus, PanelRightOpen, Pencil, Plus, Trash2, Waves } from 'lucide-react';
import { Fragment, useState } from 'react';
import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub } from '@/components/ui/dropdown-menu';
import type { ItemAction, ItemActionId } from '@/lib/interaction-core';
import { cn } from '@/lib/utils';

/** The glyph of each action; here, not in `interactions.ts`, so the list's first load carries no menu glyphs. */
const GLYPH = { 'item.open': PanelRightOpen, 'item.edit': Pencil, 'item.scope': Focus, 'item.show-in': Focus, 'go.waves': Waves, 'item.complete': CircleCheckBig, 'item.status': ArrowRightLeft, 'item.scrap': CircleX, 'item.create': Plus, 'item.archive': Archive, 'item.unarchive': ArchiveRestore, 'item.delete': Trash2, 'item.copy': Copy } satisfies Record<ItemActionId | 'item.show-in', unknown>;

/** The actions of an item, or how to build them when the menu opens (a tree of many rows). */
export type ItemActions = readonly ItemAction[] | (() => readonly ItemAction[]);

interface ItemMenuProps {
  /** The item title: the trigger is named "Actions for <title>", and the menu at the pointer says it. */
  title: string;
  /** The actions of the item (`itemActions` of src/lib/interactions.ts). */
  actions: ItemActions;
  /** `small` fits a row (`--row-height` hit area); `default` fits a header. */
  size?: 'default' | 'small';
  /** The trigger is a tab stop (default). In a grid with a roving cursor, only on the cursor row. */
  tabbable?: boolean;
  /** The trigger shows on a hovered, focused or open row, while its menu is open, and always where nothing hovers (touch). */
  quiet?: boolean;
}

// A module in an object: `useMenuTrigger` keeps it as state, where a bare component would be taken for an updater.
const loadPopup = () => Promise.resolve({ Popup: ItemMenuPopup });

/** The kebab menu of one item: a framed icon button that opens the item's actions; a right click or `Shift+F10` on its row opens it too. */
export function ItemMenu({ title, actions, size = 'default', tabbable = true, quiet = false }: ItemMenuProps) {
  const { mod, props, popup } = useMenuTrigger(loadPopup);
  // Built on its first opening: a tree of 2,000 rows draws 2,000 buttons and no menu.
  const [used, setUsed] = useState(false);
  if (popup.open && !used) setUsed(true);
  return (
    <>
      <Button
        {...props}
        data-row-menu=""
        icon={EllipsisVertical}
        label={`Actions for ${title}`}
        appearance="outline"
        size={size}
        tabIndex={tabbable ? 0 : -1}
        className={cn(quiet && '[@media(hover:hover)]:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 group-aria-[current=true]/row:opacity-100 data-popup-open:opacity-100')}
      />
      {mod && used && <mod.Popup popup={popup} title={title} actions={actions} />}
    </>
  );
}

function ItemMenuPopup({ popup, title, actions }: { popup: Omit<PopupProps, 'children' | 'align'>; title: string; actions: ItemActions }) {
  const run = (entry: ItemAction) => entry.run(popup.trigger.current);
  // Back to the button, unless the entry has already taken the focus elsewhere (to the list, when the drawer of this menu closed).
  const finalFocus = () => {
    const at = document.activeElement;
    return !at || at === document.body || at.closest('[role="menu"]') ? popup.trigger.current : false;
  };
  return (
    <MenuPopup {...popup} align="end" heading={{ text: `“${title}”` }} finalFocus={finalFocus} className="max-h-(--available-height) min-w-40">
      {(typeof actions === 'function' ? actions() : actions).map((action) => {
        const glyph = action.glyph ?? GLYPH[action.id as ItemActionId | 'item.show-in'];
        return (
          <Fragment key={action.id}>
            {action.separated && <DropdownMenuSeparator />}
            {action.items ? (
              <DropdownMenuSub glyph={glyph} label={action.label} disabled={action.disabled}>
                {action.items.map((entry) => (
                  <Fragment key={entry.id}>
                    {entry.separated && <DropdownMenuSeparator />}
                    <DropdownMenuItem keyHint={entry.keys} disabled={entry.disabled} onClick={() => run(entry)}>
                      {entry.label}
                    </DropdownMenuItem>
                  </Fragment>
                ))}
              </DropdownMenuSub>
            ) : (
              <DropdownMenuItem glyph={glyph} keys={action.keys ?? action.shortcut} keyHint={action.keys} appearance={action.appearance} disabled={action.disabled} onClick={() => run(action)}>
                {action.label}
              </DropdownMenuItem>
            )}
          </Fragment>
        );
      })}
    </MenuPopup>
  );
}
