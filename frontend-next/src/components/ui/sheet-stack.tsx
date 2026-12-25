import { Fragment, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** One step of a docked stack: a full sheet or the spine it folds to. */
export interface SheetStackEntry {
  /** Keeps the step in place while the stack changes around it. */
  key: string;
  /** The spine of a folded step. Give either this or `sheet`. */
  spine?: ReactNode;
  /** The sheet of a full step; it gets the element of its column to dock into (`SideSheet`'s `dock`). */
  sheet?: (dock: HTMLElement) => ReactNode;
  /** A plain click in the column of a full sheet, off its links, buttons, rows and open menus, which act themselves (an older step becomes the newest). A click that opens a new tab is not one. */
  onPress?: () => void;
}

type SheetStackProps = {
  /** The side column of a SplitView the stack portals itself into. `null` while the column is not there. */
  dock: HTMLElement | null;
  /** The steps, the oldest first. */
  entries: readonly SheetStackEntry[];
  /** A sheet takes the whole width of the column instead of 28rem; give one entry then. */
  expanded?: boolean;
};

const plain = (event: MouseEvent) => event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
const control = (event: MouseEvent) => event.target instanceof Element && event.target.closest('a, button, [role=row], [role=menu]') !== null;

/** A column that waits for its element, so the sheet inside has a place to dock into. */
function Column({ wide, sheet, onPress }: { wide: boolean; sheet: NonNullable<SheetStackEntry['sheet']>; onPress?: () => void }) {
  const [dock, setDock] = useState<HTMLElement | null>(null);
  return (
    <div ref={setDock} onClick={onPress && ((event) => plain(event) && !control(event) && onPress())} className={wide ? 'min-w-0 flex-1' : 'w-112 shrink-0'}>
      {dock && sheet(dock)}
    </div>
  );
}

/**
 * Steps side by side in the side column of a SplitView: the older ones as spines, the newest as full sheets, each in a column of its own.
 * It knows no item; the host decides which steps fold.
 */
export function SheetStack({ dock, entries, expanded = false }: SheetStackProps) {
  if (!dock) return null;
  return createPortal(
    <div className="flex items-start gap-2">
      {entries.map(({ key, spine, sheet, onPress }) => (
        <Fragment key={key}>{sheet ? <Column wide={expanded} sheet={sheet} onPress={onPress} /> : spine}</Fragment>
      ))}
    </div>,
    dock
  );
}
