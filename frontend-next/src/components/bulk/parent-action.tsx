import { Popover } from '@base-ui/react/popover';
import { useCallback, useId, useMemo, useState } from 'react';
import { ParentPicker } from '@/components/item-picker/parent-picker';
import { typesOf } from '@/components/item-picker/model';
import { ReasonText } from '@/components/item-edit/write-notice';
import { mutator } from '@/lib/client';
import { fetchItemIds, type FetchIds } from '@/lib/item-ids';
import { liveStore } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { useBulk } from './bulk-bar';
import { bulkChanges } from './bulk-model';

const TRIGGER =
  'inline-flex min-h-8 items-center gap-1 rounded-md border border-border-strong px-3 text-sm text-text hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-60';
const POPUP = 'z-50 w-80 max-w-[90vw] rounded-md border border-border bg-popover p-3 text-sm text-text shadow-md outline-none';

/**
 * Sets, clears or creates the parent of the checked rows. The picker offers only items that may hold every checked row; a typed
 * text that names none can be created as the type that comes first among the eligible ones, and the rows are moved under it.
 */
export function ParentAction() {
  const { rows, off, run } = useBulk();
  const workflow = useWorkflow();
  const [open, setOpen] = useState(false);
  const [eligible, setEligible] = useState<readonly string[]>([]);
  const reasonId = useId();
  const parentFor = useMemo(() => ({ items: rows.map((row) => row.id) }), [rows]);
  // The picker's own empty-search answer is the eligible set; keep it to name the type a new parent would have.
  const fetchIds = useCallback<FetchIds>(async (filter, signal) => {
    const ids = await fetchItemIds(filter, signal);
    if (!filter.search) setEligible(ids);
    return ids;
  }, []);
  const type = typesOf(eligible, liveStore.getSnapshot().rows, (name) => workflow.type(name).order)[0];

  const move = (parent: string) => {
    setOpen(false);
    void run((current) => bulkChanges(current, 'parent', parent));
  };
  const create = (title: string) => {
    if (!type) return;
    setOpen(false);
    void run(
      (current, created) => (created ? bulkChanges(current, 'parent', created.id) : []),
      async () => {
        const item = await mutator.createItem({ title, type });
        return { id: item.id, title: item.title };
      }
    );
  };

  return (
    <Popover.Root open={open && off === null} onOpenChange={(next) => setOpen(next && off === null)}>
      <Popover.Trigger
        aria-disabled={off !== null || undefined}
        aria-describedby={off !== null ? reasonId : undefined}
        title={off ?? undefined}
        data-testid="bulk-parent"
        className={TRIGGER}
      >
        Parent
      </Popover.Trigger>
      {off !== null && <ReasonText id={reasonId} text={off} />}
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup aria-label="Parent of the checked items" className={POPUP}>
            <ParentPicker
              parentFor={parentFor}
              label="Parent"
              autoFocus
              fetchIds={fetchIds}
              onPick={move}
              onClear={() => move('')}
              onCreate={type ? create : undefined}
              labels={type ? { create: (text) => `Create “${text}” as ${type}` } : undefined}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
