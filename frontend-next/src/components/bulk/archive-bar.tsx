import { useEffect, useLayoutEffect, useMemo } from 'react';
import { WRITES_OFF } from '@/lib/connection';
import type { Row } from '@/lib/live-store';
import { useConnectionState } from '@/lib/use-items';
import { BulkArchiveButton } from './bulk-archive-button';
import { bulkChanges, checkedRows, doneSentence } from './bulk-model';
import { BulkPanel } from './bulk-panel';
import { useBulkRun } from './use-bulk-run';

type ArchiveBarProps = {
  /** The checked item IDs. The bar drops the ones the view no longer shows. */
  checked: ReadonlySet<string>;
  /** The next set of checked IDs: the ones that left the view dropped, or none after Clear. */
  onCheckedChange: (checked: ReadonlySet<string>) => void;
  /** The rows the Archive view shows. */
  rows: readonly Row[];
  /** `true` while a write runs or there is something to show or to undo: the page then keeps the bar although no row is checked. */
  onKeep: (keep: boolean) => void;
  /** The title of an archived item, for the lines of a refusal. */
  titleOf: (id: string) => string;
};

/**
 * The bar of the Archive view: the one change an archived item takes, "Unarchive" of all checked ones, what it did and Undo of it. It
 * is one `updateItems` with the etags of the rows, so one refusal moves none.
 */
export function ArchiveBar({ checked, onCheckedChange, rows: result, onKeep, titleOf }: ArchiveBarProps) {
  const connection = useConnectionState();
  const rows = useMemo(() => checkedRows(checked, result), [checked, result]);
  // A row that left the view (filter, search, unarchived) is unchecked, and stays so when it returns.
  useLayoutEffect(() => {
    if (rows.length !== checked.size) onCheckedChange(new Set(rows.map((row) => row.id)));
  }, [rows, checked, onCheckedChange]);
  const { busy, outcome, run, again, dismiss, undo } = useBulkRun(rows);
  useEffect(() => onKeep(busy || outcome !== null || undo !== null), [onKeep, busy, outcome, undo]);
  const reason = connection === 'live' ? null : WRITES_OFF[connection];

  return (
    <BulkPanel
      count={rows.length}
      reason={reason}
      busy={busy}
      onClear={() => {
        onCheckedChange(new Set());
        onKeep(false);
      }}
      onUndo={undo ?? undefined}
      outcome={outcome}
      titleOf={titleOf}
      onAgain={again}
      onDismiss={dismiss}
      menus={[
        <BulkArchiveButton
          key="unarchive"
          unarchive
          count={rows.length}
          total={rows.length}
          disabled={reason ?? (busy ? 'A bulk change is being written.' : null)}
          onPick={() => void run((current) => bulkChanges(current, 'archived', 'false', ''), undefined, (count) => doneSentence('archived', 'false', count, titleOf))}
        />
      ]}
    />
  );
}
