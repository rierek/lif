import { Fragment, useState, type ReactNode } from 'react';
import { SideSheet, type SideSheetProps } from '@/components/ui/side-sheet';
import { useItem, useStoreLoaded } from '@/lib/use-items';
import { ItemHeaderMeta } from './header-meta';

export type ItemSideSheetProps = Omit<SideSheetProps, 'title' | 'meta' | 'children'> & {
  /** The item the sheet shows; it stays while the sheet leaves. */
  id: string;
  /** The content of the item (`ItemContent` with the navigation of the host). */
  children: ReactNode;
};

/**
 * The side sheet of one item: its title and meta line above the content the host passes. It holds no routing: the host sets `open`
 * and answers `onClose`, so nothing here moves history.
 */
export function ItemSideSheet({ id, children, ...sheet }: ItemSideSheetProps) {
  const item = useItem(id);
  const loaded = useStoreLoaded();
  // The store holds no archived item, so a row that was never there says nothing: the content asks the server. An item that was
  // in the store and left it (deleted, archived) remounts the content, which asks again and shows what the server says now.
  const [seen, setSeen] = useState<string | null>(null);
  if (item && seen !== id) setSeen(id);
  const gone = seen === id && !item;
  return (
    <SideSheet {...sheet} title={item?.title ?? (loaded ? id : 'Loading')} meta={<ItemHeaderMeta id={id} />}>
      <Fragment key={gone ? 'gone' : 'here'}>{children}</Fragment>
    </SideSheet>
  );
}
