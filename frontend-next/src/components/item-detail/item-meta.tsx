import type { Row } from '@/lib/live-store';
import { useItem } from '@/lib/use-items';
import { Badge } from '@/components/ui/badge';
import { CopyButton } from '@/components/ui/copy-button';
import { entryBadge, useWorkflow } from '@/lib/workflow';

type ItemMetaProps = {
  /** The item. */
  id: string;
  /** Its status, type and priority; without a row only the id shows. */
  row: Pick<Row, 'status' | 'type' | 'priority'> | undefined;
  /** The title as an `h2` above the line, where no header above names the item (an archived item). */
  title?: string;
};

/** The quiet line under an item's title: the id (a button that copies it), then status, type and priority. */
export function ItemMeta({ id, row, title }: ItemMetaProps) {
  const workflow = useWorkflow();
  const line = (
    <p data-testid="item-meta" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
      <CopyButton text={id} what="the id" />
      {row && <Badge {...entryBadge(workflow.status(row.status))} data-testid="status" />}
      {row && <Badge {...entryBadge(workflow.type(row.type))} data-testid="type" />}
      {row?.priority && <Badge {...entryBadge(workflow.priority(row.priority))} data-testid="priority" />}
    </p>
  );
  if (title === undefined) return line;
  return (
    <header className="grid grid-cols-1 gap-1">
      <h2 data-testid="title" className="text-base font-semibold">
        {title}
      </h2>
      {line}
    </header>
  );
}

type ItemHeaderMetaProps = {
  /** The item; its row comes from the live store. */
  id: string;
};

/** For the header of the host: the meta line of the item in the live store. An archived item has no row there; its content shows the line itself. */
export function ItemHeaderMeta({ id }: ItemHeaderMetaProps) {
  const row = useItem(id);
  return row ? <ItemMeta id={id} row={row} /> : null;
}
