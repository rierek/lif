import { useEffect, useRef, useState } from 'react';
import { Drawer, DrawerContent, DrawerHeader } from '@/components/ui/drawer';
import { useItem, useStoreLoaded } from '@/lib/use-items';
import { ItemHeaderMeta } from '@/components/item-detail/header-meta';
import { ConflictBanner } from '@/components/item-edit/conflict-banner';
import { conflictBannerProps } from '@/components/item-edit/conflict-banner-model';
import { TitleField } from '@/components/item-edit/title-field';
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

// A field with its own Escape: a text input, a textarea, a select or an editable region. The docked drawer holds the same rule inside.
const isTextField = (target: EventTarget | null | undefined) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest('textarea, select, input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=reset])') !== null);

const LABELS = { close: 'Close', fullscreen: 'Expand', exitFullscreen: 'Collapse' };

/** Below the header: the banner of a foreign change over a pending one, or the message of a refused write; nothing otherwise. */
function ItemConflict({ id, onResolved }: { id: string; onResolved: () => void }) {
  const { view, keepMine, reload, dismiss } = useItemWrite(id);
  // The button that was pressed leaves with the banner: the focus goes to the heading first, so it never falls to the page.
  const props = conflictBannerProps(view, {
    keepMine: () => {
      onResolved();
      void keepMine();
    },
    reload: () => {
      onResolved();
      reload();
    }
  });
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
      onOpenChange={(next, details) => {
        // A field with its own Escape (the title field, a combobox) handled the key: it is none of the drawer's. The docked drawer has the same rule inside.
        if (!next && details.reason === 'escape-key' && (details.event?.defaultPrevented || isTextField(details.event?.target))) return details.cancel();
        if (!next) onClose();
      }}
      onOpenChangeComplete={(next) => !next && onClosed()}
    >
      <DrawerContent container={dock ?? undefined} width="28rem" className={dock ? DOCKED : undefined} initialFocus={title} finalFocus={false}>
        <DrawerHeader ref={title} tabIndex={-1} aria-label={item?.title} labels={LABELS} meta={<ItemHeaderMeta id={id} />} className="not-focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
          <TitleField id={id} fallback={loaded ? id : 'Loading'} />
        </DrawerHeader>
        <ItemConflict id={id} onResolved={() => title.current?.focus()} />
        <ItemDetails key={gone ? 'gone' : 'here'} id={id} heading={title} onScope={onScope} onDeleted={() => setDeleted(id)} />
      </DrawerContent>
    </Drawer>
  );
}
