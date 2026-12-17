import { useNavigate, useRouter } from '@tanstack/react-router';
import { useMemo, type RefObject } from 'react';
import { ItemContent, type ItemNav } from '@/components/item-detail/item-content';
import { ItemActions } from '@/components/item-edit/item-actions';

/**
 * The drawer content, with the navigation of this router: items open at `?item=<id>`, the view state stays. A switch replaces the
 * entry and keeps its mark, so one Back still closes the drawer; a scope is a view change of the page, which drops the mark.
 * `heading` is the drawer heading: the focus goes there when Complete or Scrap removes the buttons that held it. `onDeleted` closes the drawer after a Delete.
 */
export function ItemDetails({ id, heading, onScope, onDeleted }: { id: string; heading: RefObject<HTMLElement | null>; onScope: (id: string) => void; onDeleted: () => void }) {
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
    <>
      <ItemActions id={id} heading={heading} onDeleted={onDeleted} />
      <ItemContent id={id} nav={nav} />
    </>
  );
}
