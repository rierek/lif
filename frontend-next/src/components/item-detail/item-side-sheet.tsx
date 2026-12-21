import { Fragment, useState, type ReactNode } from 'react';
import { SideSheet, type SideSheetProps } from '@/components/ui/side-sheet';
import { ItemMenu } from '@/components/item/item-menu';
import type { ItemAction } from '@/lib/item-actions';
import { useItem, useStoreLoaded } from '@/lib/use-items';
import { TagList } from '@/components/item/tag-list';
import { ItemMeta } from './item-meta';

export type ItemSideSheetProps = Omit<SideSheetProps, 'title' | 'lead' | 'meta' | 'children'> & {
  /** The item the sheet shows; it stays while the sheet leaves. */
  id: string;
  /** The actions of the item (`itemActions`): the item menu stands right of the ID. No menu without actions. */
  actions?: readonly ItemAction[];
  /** The content of the item (`ItemContent` with the navigation of the host). */
  children: ReactNode;
};

/**
 * The side sheet of one item: above its title the type, the priority and the ID (ItemMeta), under it the tags, then the content the host
 * passes. It holds no routing: the host sets `open` and answers `onClose`, so nothing here moves history. An archived item is not in the
 * store: the sheet shows its ID, and the content shows the head itself.
 */
export function ItemSideSheet({ id, actions = [], children, ...sheet }: ItemSideSheetProps) {
  const item = useItem(id);
  const loaded = useStoreLoaded();
  // The store holds no archived item, so a row that was never there says nothing: the content asks the server. An item that was
  // in the store and left it (deleted, archived) remounts the content, which asks again and shows what the server says now.
  const [seen, setSeen] = useState<string | null>(null);
  if (item && seen !== id) setSeen(id);
  const gone = seen === id && !item;
  return (
    <SideSheet
      {...sheet}
      focusKey={id}
      title={item?.title ?? (loaded ? id : 'Loading')}
      lead={item && <ItemMeta id={id} row={item} menu={actions.length > 0 && <ItemMenu title={item.title} actions={actions} size="small" />} />}
      meta={item && item.tags.length > 0 && <TagList tags={item.tags} />}
    >
      <Fragment key={gone ? 'gone' : 'here'}>{children}</Fragment>
    </SideSheet>
  );
}
