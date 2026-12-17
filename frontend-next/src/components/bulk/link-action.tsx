import { Popover } from '@base-ui/react/popover';
import { useId, useMemo, useState } from 'react';
import { Combobox } from '@/components/combobox/combobox';
import { ReasonText } from '@/components/item-edit/write-notice';
import { ItemPicker } from '@/components/item-picker/item-picker';
import { rowsOf } from '@/components/item-picker/model';
import { liveStore, type Row } from '@/lib/live-store';
import { useSnapshot } from '@/lib/use-items';
import { TypeBadge } from '@/lib/workflow-badge';
import { useBulk } from './bulk-bar';
import { bulkChanges, linkedTo, linkIndex, type LinkField } from './bulk-model';

const TRIGGER =
  'inline-flex min-h-8 items-center gap-1 rounded-md border border-border-strong px-3 text-sm text-text hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-60';
const POPUP = 'z-50 grid w-80 max-w-[90vw] gap-3 rounded-md border border-border bg-popover p-3 text-sm text-text shadow-md outline-none';
const NO_FILTER = {};
const title = (row: Row) => row.title;
const key = (row: Row) => row.id;

/**
 * One link direction of the checked rows: a button that opens "Add" (any item may be picked; the server refuses a bad target when it
 * writes) and "Remove" (the items linked to a checked row in this direction, whichever file declares the link).
 */
export function LinkAction({ direction, label }: { direction: 'blockedBy' | 'blocking'; label: string }) {
  const { rows, off, run } = useBulk();
  const { rows: live } = useSnapshot();
  const [open, setOpen] = useState(false);
  const reasonId = useId();
  const field = (verb: 'add' | 'remove'): LinkField => `${verb}${direction === 'blockedBy' ? 'BlockedBy' : 'Blocking'}`;
  // Read only while the popup is open: the index walks every live row.
  const linked = useMemo(() => {
    if (!open) return new Map<string, number>();
    return linkedTo(rows, direction, linkIndex(live.values()));
  }, [open, rows, direction, live]);
  const removable = useMemo(() => rowsOf([...linked.keys()], live), [linked, live]);

  const change = (verb: 'add' | 'remove', id: string) => {
    setOpen(false);
    void run((current) => bulkChanges(current, field(verb), id, '', linkIndex(liveStore.getSnapshot().rows.values())));
  };

  return (
    <Popover.Root open={open && off === null} onOpenChange={(next) => setOpen(next && off === null)}>
      <Popover.Trigger
        aria-disabled={off !== null || undefined}
        aria-describedby={off !== null ? reasonId : undefined}
        title={off ?? undefined}
        data-testid={`bulk-${direction}`}
        className={TRIGGER}
      >
        {label}
      </Popover.Trigger>
      {off !== null && <ReasonText id={reasonId} text={off} />}
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup aria-label={`Links ${label} of the checked items`} className={POPUP}>
            <ItemPicker filter={NO_FILTER} label={`Add ${label.toLowerCase()}`} autoFocus onPick={(id) => change('add', id)} />
            <RemoveField label={`Remove ${label.toLowerCase()}`} items={removable} count={(id) => linked.get(id) ?? 0} total={rows.length} onPick={(id) => change('remove', id)} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function RemoveField({ label, items, count, total, onPick }: { label: string; items: readonly Row[]; count: (id: string) => number; total: number; onPick: (id: string) => void }) {
  const labelId = useId();
  return (
    <div className="grid gap-1">
      <span id={labelId} className="text-xs text-text-muted">
        {label}
      </span>
      <Combobox<Row>
        aria-labelledby={labelId}
        items={items}
        itemLabel={title}
        itemKey={key}
        value={null}
        onValueChange={(row) => row && onPick(row.id)}
        renderItem={(row) => (
          <span className="flex min-w-0 flex-1 flex-wrap items-start gap-x-2">
            <span className="min-w-0 flex-1 wrap-anywhere">{row.title}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs text-text-muted">
              <TypeBadge type={row.type} />
              <span className="font-mono">{row.id}</span>
            </span>
            <span className="basis-full text-xs text-text-muted">
              changes {count(row.id)} · already {total - count(row.id)}
            </span>
          </span>
        )}
        placeholder="Linked items"
      />
    </div>
  );
}
