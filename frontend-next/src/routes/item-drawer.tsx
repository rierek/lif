import { useEffect, useRef, useState } from 'react';
import { Drawer, DrawerContent, DrawerHeader } from '@/components/ui/drawer';
import { useItem, useStoreLoaded } from '@/lib/use-items';
import { ItemHeaderMeta } from '@/components/item-detail/header-meta';
import { ConflictBanner } from '@/components/item-edit/conflict-banner';
import { conflictBannerProps } from '@/components/item-edit/conflict-banner-model';
import { WriteNotice } from '@/components/item-edit/write-notice';
import { useItemWrite } from '@/lib/use-item-write';
import { ItemDetails } from './item-details';

export interface ItemDrawerProps {
  /** The item the drawer shows; it stays while the panel leaves. */
  id: string;
  /** Whether the panel is open: `item` is in the URL. */
  open: boolean;
  /** From `md` up the drawer docks beside the list and is not modal; under it, it is the modal edge drawer. */
  desk: boolean;
  /** The column the drawer docks in (desk). `null` while the column is not there; the drawer is then closed. */
  dock: HTMLElement | null;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** Set the list scope to an item (a view change: the open item stays, the drawer's history mark goes). */
  onScope: (id: string) => void;
  /** Take `item` out of the URL (`closeItem` of the items page). */
  onClose: () => void;
  /** The panel has left, after its exit animation. */
  onClosed: () => void;
}

// The docked panel takes the height of its column (`--dock-h`, set by the page) instead of the FEK default of the window height less 2rem,
// which ignores the header above the column. Expanded, the readable width grows to hold a main column and a side column (76rem).
const DOCKED = 'h-(--dock-h) max-h-(--dock-h) data-expanded:[--drawer-px:max(1rem,calc((100cqw-76rem)/2))]';

const LABELS = { close: 'Close', fullscreen: 'Expand', exitFullscreen: 'Collapse' };

/** Below the header: the banner of a foreign change over a pending one, or the message of a refused write; nothing otherwise. */
function ItemConflict({ id }: { id: string }) {
  const { view, keepMine, reload, dismiss } = useItemWrite(id);
  const props = conflictBannerProps(view, { keepMine: () => void keepMine(), reload });
  return (
    <>
      <WriteNotice view={view} onDismiss={dismiss} />
      {props && (
        <div className="mb-4">
          <ConflictBanner {...props} />
        </div>
      )}
    </>
  );
}

/**
 * The drawer of the open item, loaded on the first open and kept mounted after it. The page owns the URL: it sets `open` by `item`
 * and closes by removing `item`, so every user close (button, Escape, outside press, swipe) acts through `onClose` and nothing here
 * moves history.
 */
export default function ItemDrawer({ id, open, desk, dock, expanded, onExpandedChange, onScope, onClose, onClosed }: ItemDrawerProps) {
  const item = useItem(id);
  const loaded = useStoreLoaded();
  // The store holds no archived item, so a row that was never there says nothing: the content asks the server. An item that was
  // in the store and left it (deleted, archived) remounts the content, which asks again and shows what the server says now.
  const [seen, setSeen] = useState<string | null>(null);
  if (item && seen !== id) setSeen(id);
  const gone = seen === id && !item;
  const title = useRef<HTMLHeadingElement>(null);
  // After a Delete the drawer closes once the row has left the store: the page puts the focus on the list at the close, and a row that is
  // still there would take it just before it goes.
  const [deleted, setDeleted] = useState<string | null>(null);
  if (deleted && deleted !== id) setDeleted(null);
  useEffect(() => {
    if (deleted === id && gone) {
      setDeleted(null);
      onClose();
    }
  }, [deleted, id, gone, onClose]);
  return (
    <Drawer
      open={open}
      modal={!desk}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      // A docked drawer sits beside the list: a click on a row is no outside press, it switches the item.
      disablePointerDismissal={desk}
      onOpenChange={(next) => !next && onClose()}
      onOpenChangeComplete={(next) => !next && onClosed()}
    >
      <DrawerContent container={dock ?? undefined} width="28rem" className={dock ? DOCKED : undefined} initialFocus={title} finalFocus={false}>
        <DrawerHeader ref={title} tabIndex={-1} labels={LABELS} meta={<ItemHeaderMeta id={id} />} className="not-focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
          {item?.title ?? (loaded ? id : 'Loading')}
        </DrawerHeader>
        <ItemConflict id={id} />
        <ItemDetails key={gone ? 'gone' : 'here'} id={id} heading={title} onScope={onScope} onDeleted={() => setDeleted(id)} />
      </DrawerContent>
    </Drawer>
  );
}
