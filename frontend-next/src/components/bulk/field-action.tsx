import { Menu } from '@base-ui/react/menu';
import { useId, useState } from 'react';
import { ITEM, POPUP } from '@/components/item-edit/value-menu';
import { ReasonText } from '@/components/item-edit/write-notice';
import type { Entry } from '@/lib/workflow';
import { useBulk } from './bulk-bar';
import { bulkChanges, type BulkField } from './bulk-model';

const TRIGGER =
  'inline-flex min-h-8 items-center gap-1 rounded-md border border-border-strong px-3 text-sm text-text hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

/**
 * One field of the checked rows as a button that opens a menu of the values to set. Each value shows how many checked items it
 * changes and how many already have it; a value no item lacks cannot be picked. While the writes are off or one is running
 * the button stays the same element (the focus stays) and names the reason.
 */
export function FieldAction({ field, label, entries }: { field: BulkField; label: string; entries: readonly Entry[] }) {
  const { rows, off, defaultPriority, run } = useBulk();
  const [open, setOpen] = useState(false);
  const reasonId = useId();
  return (
    <Menu.Root open={open && off === null} onOpenChange={(next) => setOpen(next && off === null)}>
      <Menu.Trigger
        aria-disabled={off !== null || undefined}
        aria-describedby={off !== null ? reasonId : undefined}
        title={off ?? undefined}
        data-testid={`bulk-${field}`}
        className={TRIGGER}
      >
        {label}
      </Menu.Trigger>
      {off !== null && <ReasonText id={reasonId} text={off} />}
      <Menu.Portal>
        <Menu.Positioner align="start" sideOffset={4} className="z-50">
          <Menu.Popup aria-label={label} className={POPUP}>
            {entries.map((entry) => {
              const changes = bulkChanges(rows, field, entry.name, defaultPriority).length;
              return (
                <Menu.Item
                  key={entry.name}
                  disabled={changes === 0}
                  onClick={() => run((current) => bulkChanges(current, field, entry.name, defaultPriority))}
                  className={`${ITEM} data-disabled:opacity-60`}
                >
                  <span>{entry.name}</span>
                  <span className="ml-auto pl-4 text-xs text-text-muted">
                    changes {changes} · already {rows.length - changes}
                  </span>
                </Menu.Item>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
