import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import { MORE } from '@/lib/glyphs';

// The menu loads on the first focus, hover or press of the dots, with the menu code and everything it does.
const loadMenu = () => Promise.all([import('@/components/data-table/data-table-menus'), import('./saved-view-menu-items')]).then(([table, items]) => ({ ...table, ...items }));

export interface SavedViewMenuProps {
  /** The view the entries act on. */
  id: string;
  /** Its name: the button is named "Actions for <name>". */
  name: string;
  /** Called when "Delete" runs: what the message with Undo could not be reached from closes. */
  onDeleted?: () => void;
}

/** The three dots of one saved view: rename, move, home page, delete. */
export function SavedViewMenu({ id, name, onDeleted }: SavedViewMenuProps) {
  const { mod, props, popup } = useMenuTrigger(loadMenu);
  return (
    <>
      <Button icon={MORE} label={`Actions for ${name}`} size="small" className="pointer-coarse:size-11" {...props} />
      {mod && (
        <mod.MenuPopup {...popup} align="start">
          <mod.SavedViewMenuItems id={id} onDeleted={onDeleted} />
        </mod.MenuPopup>
      )}
    </>
  );
}
