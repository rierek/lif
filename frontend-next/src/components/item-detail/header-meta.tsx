import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ValueMenu } from '@/components/item-edit/value-menu';
import { disabledText } from '@/components/item-edit/write-notice';
import type { Row } from '@/lib/live-store';
import { useItemWrite, type ItemWrite } from '@/lib/use-item-write';
import { PriorityBadge, StatusBadge, TypeBadge } from '@/lib/workflow-badge';
import { colorValue, useWorkflow, type Entry } from '@/lib/workflow';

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

/** The quiet line under an item's title: the id (a button that copies it), then status, type and priority. `status` replaces the status badge. */
export function ItemMeta({ id, row, status }: { id: string; row: Pick<Row, 'status' | 'type' | 'priority'> | undefined; status?: ReactNode }) {
  return (
    <p data-testid="item-meta" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
      <CopyId id={id} />
      {row && (status ?? <StatusBadge status={row.status} />)}
      {row && <TypeBadge type={row.type} />}
      {row?.priority && <PriorityBadge priority={row.priority} />}
    </p>
  );
}

/** The choice of a menu: the colour dot and the name. */
const Choice = ({ entry }: { entry: Entry }) => (
  <span className="inline-flex items-center gap-2">
    <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: colorValue(entry.color) }} />
    {entry.name}
  </span>
);

/** The status as a menu of every status an edit may set: the archive statuses come from Complete and Scrap only. */
function StatusMenu({ write, row }: { write: ItemWrite; row: Row }) {
  const workflow = useWorkflow();
  const choices = workflow.statuses.filter((entry) => !entry.archive).map((entry) => ({ value: entry.name, content: <Choice entry={entry} /> }));
  return (
    <ValueMenu
      label="Status"
      testId="status-menu"
      value={row.status}
      choices={choices}
      onPick={(status) => void write.write({ status })}
      disabledReason={disabledText(write.disabledReason)}
    >
      <StatusBadge status={row.status} />
    </ValueMenu>
  );
}

/** For the header of the host: the meta line of the item in the live store, with the field menus. An archived item has no row there; its content shows the line itself. */
export function ItemHeaderMeta({ id }: { id: string }) {
  const write = useItemWrite(id);
  const row = write.shown;
  return row ? <ItemMeta id={id} row={row} status={<StatusMenu write={write} row={row} />} /> : null;
}
