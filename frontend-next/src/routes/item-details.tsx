import { useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { useMemo } from 'react';
import { ItemHeaderMeta } from '@/components/item-detail/header-meta';
import { ItemContent, type ItemNav } from '@/components/item-detail/item-content';
import { searchToView, viewToSearch } from '@/lib/view-url';

/** The drawer content, with the navigation of this router: items open at `/items/<id>/details`, the view state stays.
 * Both moves replace the entry, so closing the drawer still steps back to the list (`closeDetail` counts the entries). */
export function ItemDetails() {
  const { id } = useParams({ from: '/items/$id/details' });
  const navigate = useNavigate();
  const router = useRouter();
  const nav = useMemo<ItemNav>(
    () => ({
      href: (to) => router.buildLocation({ to: '/items/$id/details', params: { id: to }, search: true }).href,
      open: (to) => void navigate({ to: '/items/$id/details', params: { id: to }, search: true, replace: true }),
      scope: (to) =>
        void navigate({ to: '.', search: (prev: { view?: string }) => viewToSearch({ ...searchToView(prev), scope: to }), replace: true })
    }),
    [navigate, router]
  );
  // Interim: the drawer shell of beans-1osa puts ItemHeaderMeta in its header under the title; then drop it here.
  return (
    <div className="@container grid grid-cols-1 gap-5">
      <ItemHeaderMeta id={id} />
      <ItemContent id={id} nav={nav} />
    </div>
  );
}
