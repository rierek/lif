import type { MouseEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** What the host of the content decides: where an item opens and what scoping the list means. */
export interface ItemNav {
  /** The address of an item, for the link (copy, open in a new tab). */
  href: (id: string) => string;
  /** Open an item as the next step of the stack of drawers. */
  open: (id: string) => void;
  /** Scope the list to an item; the drawer stays open on the item it shows. */
  scope: (id: string) => void;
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
 * browser's (a new tab). The text takes two lines at most and stays underlined, so it reads as a link.
 */
export function ItemLink({ nav, id, title, inline = false, children }: ItemLinkProps) {
  const go = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // the browser opens it
    event.preventDefault();
    nav.open(id);
  };
  return (
    <a href={nav.href(id)} onClick={go} title={title} className={cn('wrap-anywhere underline underline-offset-2 hover:decoration-2', !inline && 'line-clamp-2 w-fit max-w-full min-w-0')}>
      {children}
    </a>
  );
}
