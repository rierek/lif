import { useEffect, useRef, useState } from 'react';
import type { Row } from '@/lib/live-store';
import { useItem } from '@/lib/use-items';
import { Badge } from '@/components/ui/badge';
import { entryBadge, useWorkflow } from '@/lib/workflow';

function CopyId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = () => {
    void navigator.clipboard?.writeText(id).then(() => {
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    }, () => undefined);
  };
  return (
    <button
      type="button"
      onClick={copy}
      title={copied ? 'Copied' : 'Copy the id'}
      aria-label={copied ? `Copied ${id}` : `Copy the id ${id}`}
      className="rounded-sm font-mono hover:text-text focus-visible:text-text"
    >
      {id}
    </button>
  );
}

/** The quiet line under an item's title: the id (a button that copies it), then status, type and priority. */
export function ItemMeta({ id, row }: { id: string; row: Pick<Row, 'status' | 'type' | 'priority'> | undefined }) {
  const workflow = useWorkflow();
  return (
    <p data-testid="item-meta" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
      <CopyId id={id} />
      {row && <Badge {...entryBadge(workflow.status(row.status))} data-testid="status" />}
      {row && <Badge {...entryBadge(workflow.type(row.type))} data-testid="type" />}
      {row?.priority && <Badge {...entryBadge(workflow.priority(row.priority))} data-testid="priority" />}
    </p>
  );
}

/** For the header of the host: the meta line of the item in the live store. An archived item has no row there; its content shows the line itself. */
export function ItemHeaderMeta({ id }: { id: string }) {
  const row = useItem(id);
  return row ? <ItemMeta id={id} row={row} /> : null;
}
