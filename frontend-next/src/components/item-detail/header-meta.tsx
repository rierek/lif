import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ValueMenu } from '@/components/item-edit/value-menu';
import { disabledText } from '@/components/item-edit/write-notice';
import type { Row } from '@/lib/live-store';
import { useItemWrite, type ItemWrite } from '@/lib/use-item-write';
import { PriorityBadge, StatusBadge, TypeBadge } from '@/lib/workflow-badge';
import { colorValue, useWorkflow, type Entry, type Workflow } from '@/lib/workflow';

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

/** The quiet line under an item's title: the id (a button that copies it), then status, type and priority. `status`, `type` and `priority` replace the badges. */
export function ItemMeta({
  id,
  row,
  status,
  type,
  priority
}: {
  id: string;
  row: Pick<Row, 'status' | 'type' | 'priority'> | undefined;
  status?: ReactNode;
  type?: ReactNode;
  priority?: ReactNode;
}) {
  return (
    <p data-testid="item-meta" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
      <CopyId id={id} />
      {row && (status ?? <StatusBadge status={row.status} />)}
      {row && (type ?? <TypeBadge type={row.type} />)}
      {row && (priority ?? (row.priority && <PriorityBadge priority={row.priority} />))}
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

const NO_PRIORITY = 'No priority';

/** One field of the row as a menu of the choices an edit may set; `none` adds a choice that clears the field. */
function FieldMenu({ field, label, entries, none, write, row, children }: { field: 'status' | 'type' | 'priority'; label: string; entries: readonly Entry[]; none?: string; write: ItemWrite; row: Row; children: ReactNode }) {
  const choices = entries.map((entry) => ({ value: entry.name, content: <Choice entry={entry} /> }));
  if (none) choices.push({ value: '', content: <span className="pl-4">{none}</span> });
  return (
    <ValueMenu
      label={label}
      testId={`${field}-menu`}
      face={row[field] || none || ''}
      value={row[field]}
      choices={choices}
      onPick={(value) => void write.write({ [field]: value })}
      disabledReason={disabledText(write.disabledReason)}
    >
      {children}
    </ValueMenu>
  );
}

/** The status, type and priority menus. The archive statuses are not offered: they come from Complete and Scrap only. */
function fieldMenus(workflow: Workflow, write: ItemWrite, row: Row) {
  return {
    status: (
      <FieldMenu field="status" label="Status" entries={workflow.statuses.filter((entry) => !entry.archive)} write={write} row={row}>
        <StatusBadge status={row.status} />
      </FieldMenu>
    ),
    type: (
      <FieldMenu field="type" label="Type" entries={workflow.types} write={write} row={row}>
        <TypeBadge type={row.type} />
      </FieldMenu>
    ),
    priority: (
      <FieldMenu field="priority" label="Priority" entries={workflow.priorities} none={NO_PRIORITY} write={write} row={row}>
        {row.priority ? <PriorityBadge priority={row.priority} /> : NO_PRIORITY}
      </FieldMenu>
    )
  };
}

/** For the header of the host: the meta line of the item in the live store, with the field menus. An archived item has no row there; its content shows the line itself. */
export function ItemHeaderMeta({ id }: { id: string }) {
  const write = useItemWrite(id);
  const workflow = useWorkflow();
  const row = write.shown;
  return row ? <ItemMeta id={id} row={row} {...fieldMenus(workflow, write, row)} /> : null;
}
