import { useNavigate, useRouter } from '@tanstack/react-router';
import { useMemo } from 'react';
import { ItemContent } from '@/components/item-detail/item-content';
import type { ItemNav } from '@/components/item-detail/item-link';
import { ItemSideSheet, type ItemSideSheetProps } from '@/components/item-detail/item-side-sheet';

export type ItemDetailsProps = Omit<ItemSideSheetProps, 'children'> & {
  /** Set the list scope to an item (a view change: the open item stays, the sheet's history mark goes). */
  onScope: (id: string) => void;
};

/**
 * The side sheet of the open item with the navigation of this router: items open at `?item=<id>`, the view state stays. A switch
 * replaces the entry and keeps its mark, so one Back still closes the sheet; a scope is a view change of the page, which drops the
 * mark. The items page loads it on the first open and keeps it mounted after it.
 */
export default function ItemDetails({ onScope, ...sheet }: ItemDetailsProps) {
  const navigate = useNavigate();
  const router = useRouter();
  const nav = useMemo<ItemNav>(
    () => ({
      href: (to) => router.buildLocation({ to: '.', search: (prev) => ({ ...prev, item: to }) }).href,
      open: (to) => void navigate({ to: '.', search: (prev) => ({ ...prev, item: to }), replace: true, state: true }),
      scope: onScope
    }),
    [navigate, router, onScope]
  );
  return (
    <ItemSideSheet {...sheet}>
      <ItemContent key={sheet.id} id={sheet.id} nav={nav} />
    </ItemSideSheet>
  );
}
