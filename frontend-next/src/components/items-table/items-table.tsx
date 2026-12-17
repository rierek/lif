import { useNavigate, useParams } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { DataTable, initialView, type Column, type TableView } from '@/components/data-table/data-table';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { StatusBadge, TypeBadge, PriorityBadge } from '@/lib/workflow-badge';
import { useWorkflow, type Entry } from '@/lib/workflow';
import { TitleCell } from './title-cell';
import { buildLines, lineKey, type Line } from './model';

const ROW_HEIGHT = 37;
const names = (entries: readonly Entry[]) => entries.map((entry) => entry.name);
const ofItem = <V,>(get: (line: Line & { kind: 'item' }) => V, other: V) => (line: Line) => (line.kind === 'item' ? get(line) : other);

/** All items in the FEK data-table: virtual rows, sections by configured status until a person sorts. */
export function ItemsTable() {
  const { rows } = useSnapshot();
  const workflow = useWorkflow();
  const stale = useConnectionState() === 'stale';
  // Before the first snapshot the connection is stale and the store empty.
  const loading = !workflow.ready || (stale && rows.size === 0);
  const navigate = useNavigate();
  const selected = useParams({ strict: false }).id ?? null;
  const [view, setView] = useState<TableView>({ ...initialView([]), sort: [] });

  const sections = view.sort.length === 0;
  const lines = useMemo(() => buildLines(workflow, rows.values(), sections), [workflow, rows, sections]);

  const columns = useMemo<Column<Line>[]>(
    () => [
      {
        id: 'status',
        title: 'Status',
        order: names(workflow.statuses),
        value: ofItem((l) => l.row.status, null),
        cell: (line) =>
          line.kind === 'section' ? (
            <span data-testid="section" data-status={line.status.name} data-count={line.count} className="font-semibold">
              <StatusBadge status={line.status.name} /> <span className="text-text-muted">{line.count}</span>
            </span>
          ) : (
            <StatusBadge status={line.row.status} />
          )
      },
      {
        id: 'type',
        title: 'Type',
        order: names(workflow.types),
        value: ofItem((l) => l.row.type, null),
        cell: ofItem((l) => <TypeBadge type={l.row.type} />, null)
      },
      {
        id: 'priority',
        title: 'Priority',
        order: names(workflow.priorities),
        value: ofItem((l) => l.row.priority, null),
        cell: ofItem((l) => <PriorityBadge priority={l.row.priority} />, null)
      },
      { id: 'id', title: 'ID', scale: 'nominal', value: ofItem((l) => l.row.id, null) },
      {
        id: 'title',
        title: 'Title',
        value: ofItem((l) => l.row.title, null),
        cell: ofItem((l) => <TitleCell id={l.row.id} title={l.row.title} />, null)
      }
    ],
    [workflow]
  );

  const count = rows.size;
  const labels = useMemo(() => ({ hits: () => `${count} ${count === 1 ? 'item' : 'items'}` }), [count]);
  return (
    <div data-stale={stale || undefined} className={stale ? 'opacity-60' : undefined}>
      <DataTable
        label="Items"
        rows={lines}
        columns={columns}
        rowKey={lineKey}
        view={view}
        onViewChange={setView}
        narrowed
        virtual={{ rowHeight: ROW_HEIGHT, maxHeight: 'min(calc(100vh - 12rem), 600px)' }}
        state={loading ? 'loading' : 'ready'}
        selected={selected}
        onSelect={(line) => line.kind === 'item' && navigate({ to: '/items/$id', params: { id: line.row.id } })}
        labels={labels}
        empty={<p className="p-4 text-text-muted">No items yet. Create one with <code className="font-mono">lif create</code>.</p>}
      />
    </div>
  );
}
