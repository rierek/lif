import { Badge } from '@/components/ui/badge';
import { useBlocked } from '@/lib/blocked';

type ItemTitleProps = {
  /** The item; the mark follows the server's blocked state of it. */
  id: string;
  /** The title, cut to one line. */
  title: string;
};

/** The title of an item in one line, led by a mark while the server judges the item blocked. */
export function ItemTitle({ id, title }: ItemTitleProps) {
  const blocked = useBlocked(id);
  return (
    <span data-id={id} className="flex max-w-[60ch] items-center gap-2">
      {blocked && (
        <Badge appearance="outline" data-testid="blocked">
          blocked
        </Badge>
      )}
      <span data-testid="title" className="truncate">
        {title}
      </span>
    </span>
  );
}
