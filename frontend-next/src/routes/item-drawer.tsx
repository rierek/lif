import { useRef, useState } from 'react';
import { Drawer, DrawerContent, DrawerHeader } from '@/components/ui/drawer';
import { useItem, useStoreLoaded } from '@/lib/use-items';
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
  /** Take `item` out of the URL (`closeItem` of the items page). */
  onClose: () => void;
  /** The panel has left, after its exit animation. */
  onClosed: () => void;
}

const LABELS = { close: 'Close', fullscreen: 'Expand', exitFullscreen: 'Collapse' };

/**
 * The drawer of the open item, loaded on the first open and kept mounted after it. The page owns the URL: it sets `open` by `item`
 * and closes by removing `item`, so every user close (button, Escape, outside press, swipe) acts through `onClose` and nothing here
 * moves history.
 */
export default function ItemDrawer({ id, open, desk, dock, expanded, onExpandedChange, onClose, onClosed }: ItemDrawerProps) {
  const item = useItem(id);
  const loaded = useStoreLoaded();
  // The store holds no archived item, so a row that was never there says nothing: the content asks the server. An item that was
  // in the store and left it (deleted, archived) remounts the content, which asks again and shows what the server says now.
  const [seen, setSeen] = useState<string | null>(null);
  if (item && seen !== id) setSeen(id);
  const gone = seen === id && !item;
  const title = useRef<HTMLHeadingElement>(null);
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
      <DrawerContent container={dock ?? undefined} width="28rem" initialFocus={title} finalFocus={false}>
        <DrawerHeader ref={title} tabIndex={-1} labels={LABELS}>
          {item?.title ?? (loaded ? id : 'Loading')}
        </DrawerHeader>
        <ItemDetails key={gone ? 'gone' : 'here'} id={id} />
      </DrawerContent>
    </Drawer>
  );
}
