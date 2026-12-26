import type { ReactNode } from 'react';
import { plainClick } from '@/lib/plain-click';
import { cn } from '@/lib/utils';

/** What the host of the content decides: where an item opens. */
export interface ItemNav {
  /** The address of an item, for the link (copy, open in a new tab). */
  href: (id: string) => string;
  /** Open an item as the next step of the stack of drawers. */
  open: (id: string) => void;
}

type ItemLinkProps = {
  /** Where the item opens: its address and the open of the host. */
  nav: Pick<ItemNav, 'href' | 'open'>;
  /** The item the link opens. */
  id: string;
  /** The full title, the tooltip of a title cut to two lines. */
  title?: string;
  /** In a sentence: the link wraps with the words around it instead of standing as a block of two lines. */
  inline?: boolean;
  /** The text of the link. */
  children: ReactNode;
};

/**
 * A link to an item. A plain click opens it in the host (the next drawer of the stack); a click with a modifier or another button is the
 * browser's (a new tab). The text takes two lines at most and stays underlined, so it reads as a link; on its own it is 44 px high to a finger.
 */
export function ItemLink({ nav, id, title, inline = false, children }: ItemLinkProps) {
  return (
    <a href={nav.href(id)} onClick={plainClick(() => nav.open(id))} title={title} className={cn('wrap-anywhere underline underline-offset-2 hover:decoration-2', !inline && 'flex w-fit max-w-full min-w-0 items-start pointer-coarse:min-h-11')}>
      {inline ? children : <span className="line-clamp-2 min-w-0">{children}</span>}
    </a>
  );
}
