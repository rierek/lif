// What the menu of an entry holds; it loads with the first use of a menu, as the actions (`manage.ts`) do.
import { useRouter } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, House, Pencil, Trash2 } from 'lucide-react';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { useConnectionState } from '@/lib/use-items';
import { focusEntry, move, remove, rename, toggleHome } from './manage';
import { useViews } from './store';
import { OFF } from './write';

export interface SavedViewMenuItemsProps {
  /** The view the entries act on. */
  id: string;
  /** Called when "Delete" runs: what the message with Undo could not be reached from closes. */
  onDeleted?: () => void;
}

/** The entries of the menu of one view. */
export function SavedViewMenuItems({ id, onDeleted }: SavedViewMenuItemsProps) {
  const router = useRouter();
  const { views, home } = useViews();
  const off = OFF[useConnectionState()] ?? undefined;
  const at = views?.findIndex((v) => v.id === id) ?? -1;
  if (at < 0) return null;
  const shift = (to: number) => {
    void move(id, to);
    focusEntry(id, 'button');
  };
  return (
    <>
      <DropdownMenuItem glyph={Pencil} disabled={off} onClick={() => rename(id, true)}>
        Rename
      </DropdownMenuItem>
      {at > 0 && (
        <DropdownMenuItem glyph={ArrowUp} disabled={off} onClick={() => shift(at - 1)}>
          Move up
        </DropdownMenuItem>
      )}
      {at < views!.length - 1 && (
        <DropdownMenuItem glyph={ArrowDown} disabled={off} onClick={() => shift(at + 1)}>
          Move down
        </DropdownMenuItem>
      )}
      <DropdownMenuItem glyph={House} disabled={off} onClick={() => void toggleHome(id)}>
        {home === id ? 'Remove as home page' : 'Set as home page'}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem glyph={Trash2} appearance="danger" disabled={off} onClick={() => void remove(router, id, onDeleted)}>
        Delete
      </DropdownMenuItem>
    </>
  );
}
