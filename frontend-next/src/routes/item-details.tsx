import { useNavigate, useRouter } from '@tanstack/react-router';
import { useMemo } from 'react';
import { ItemContent, type ItemNav } from '@/components/item-detail/item-content';
import { useNarrow } from '@/lib/use-narrow';
import { searchToView, viewToSearch } from '@/lib/view-url';

/**
 * The drawer content, with the navigation of this router: items open at `?item=<id>`, the view state stays. A switch replaces the
 * entry and keeps its mark, so one Back still closes the drawer; a scope is a view change and drops the mark like the page's own.
 */
export function ItemDetails({ id }: { id: string }) {
  const navigate = useNavigate();
  const router = useRouter();
  const narrow = useNarrow();
  const nav = useMemo<ItemNav>(
    () => ({
      href: (to) => router.buildLocation({ to: '.', search: (prev) => ({ ...prev, item: to }) }).href,
      open: (to) => void navigate({ to: '.', search: (prev) => ({ ...prev, item: to }), replace: true, state: true }),
      scope: (to) =>
        void navigate({
          to: '.',
          search: (prev) => ({ ...viewToSearch({ ...searchToView(prev, narrow), scope: to }, narrow), item: prev.item }),
          replace: true,
          state: () => ({})
        })
    }),
    [navigate, router, narrow]
  );
  return <ItemContent id={id} nav={nav} />;
}
