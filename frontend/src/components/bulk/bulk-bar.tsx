import { useCallback, useEffect, useLayoutEffect, useMemo } from 'react';
import { tagOptions } from '@/components/find/facet-state';
import { shareBar } from '@/lib/bulk-selection';
import { shortTitle } from '@/lib/palette';
import { WRITES_OFF } from '@/lib/connection';
import { liveStore, type Row } from '@/lib/live-store';
import { NoAnswerError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { BulkArchiveButton } from './bulk-archive-button';
import { BulkLinkMenu } from './bulk-link-menu';
import { bulkChanges, checkedRows, doneSentence, linkIndex, type BulkField, type LinkField } from './bulk-model';
import { BulkPanel } from './bulk-panel';
import { BulkParentMenu } from './bulk-parent-menu';
import { BulkTagMenu } from './bulk-tag-menu';
import { BulkValueMenu } from './bulk-value-menu';
import { useBulkRun } from './use-bulk-run';

type BulkBarProps = {
  /** The checked item IDs. The bar drops the ones the view no longer shows. */
  checked: ReadonlySet<string>;
  /** The next set of checked IDs: the ones that left the view dropped, or none after Clear. */
  onCheckedChange: (checked: ReadonlySet<string>) => void;
  /** The rows of the current result: the bar counts and changes only the checked ones among them. */
  rows: readonly Row[];
  /** Another view shows: no row counts as checked and the bar draws nothing; it keeps the last change for Undo. */
  hidden?: boolean;
  /**
   * `true` while a write runs or there is something to show or to undo: the page then keeps the bar although no row is checked (a change can
   * move the checked rows out of the view, and the push of the list can do so before the answer of the write arrives).
   */
  onKeep: (keep: boolean) => void;
  /** The open saved view (its ID). With another one the report of the last run ends, as its rows are not checked any more; Undo stays. */
  view?: string | null;
  /** "Open archive" after an Archive: the Archive view at the row of `id`. */
  onOpenArchive?: (id: string) => void;
};

/**
 * The bar in place of the toolbar row while rows are checked: status, type, priority, tags, parent, blocked by, blocking and Archive of
 * all of them at once, what the last change did, and Undo of it. Each change is one `updateItems` with the etags of the rows.
 */
export function BulkBar({ checked, onCheckedChange, rows: result, hidden = false, onKeep, view, onOpenArchive }: BulkBarProps) {
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const { rows: live } = useSnapshot();
  const rows = useMemo(() => checkedRows(checked, hidden ? [] : result), [checked, hidden, result]);
  // PO3: a row that left the view (filter, search, delete, a live change) is unchecked, and stays so when it returns.
  useLayoutEffect(() => {
    if (rows.length !== checked.size) onCheckedChange(new Set(rows.map((row) => row.id)));
  }, [rows, checked, onCheckedChange]);
  const { busy, outcome, run, again, dismiss, undo, titleOf } = useBulkRun(rows);
  useEffect(() => onKeep(busy || outcome !== null || undo !== null), [onKeep, busy, outcome, undo]);
  useEffect(() => dismiss, [view, dismiss]);
  // The bar and the button that closed it are gone: the focus is on the page then, so it goes to the list.
  useEffect(
    () => () => {
      if (document.activeElement === document.body) document.querySelector<HTMLElement>('[role="grid"] tbody tr[tabindex="0"]')?.focus();
    },
    []
  );
  const tags = useMemo(() => tagOptions(live.values()), [live]);
  const reason = connection === 'live' ? null : WRITES_OFF[connection];
  const off = reason ?? (busy ? 'A bulk change is being written.' : null);
  const priority = workflow.defaults.priority;
  const finished = useCallback((row: Row) => workflow.status(row.status).archive, [workflow]);
  const set = useCallback(
    (field: BulkField, value: string) =>
      run(
        // Only finished items go into the archive; the other checked rows stay as they are, and checked.
        (current) => bulkChanges(field === 'archived' ? current.filter(finished) : current, field, value, priority),
        undefined,
        (count, was) => doneSentence(field, value, count, (id) => liveStore.getSnapshot().rows.get(id)?.title ?? id, was)
      ),
    [run, priority, finished]
  );
  // The command palette writes the checked rows through the same write.
  useEffect(() => shareBar({ off, write: set }), [off, set]);
  if (hidden) return null;

  const link = (field: LinkField, id: string) => void run((current) => bulkChanges(current, field, id, '', linkIndex(liveStore.getSnapshot().rows.values())));
  const create = (title: string, type: string) =>
    void run(
      (current, created) => (created ? bulkChanges(current, 'parent', created.id) : []),
      async () => {
        try {
          const item = await mutator.createItem({ title, type });
          return { id: item.id, title: item.title };
        } catch (error) {
          // Never sent again by itself: the item may be there, and the picker finds it then.
          if (error instanceof NoAnswerError) throw new Error(`No answer from the server. “${title}” may exist already.`);
          throw error;
        }
      },
      (count) => `Moved ${count} ${count === 1 ? 'item' : 'items'} to “${shortTitle(title)}”.`
    );
  const changes = (field: BulkField) => (value: string) => bulkChanges(rows, field, value, workflow.defaults.priority).length;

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
      titleOf={(id) => live.get(id)?.title ?? titleOf(id) ?? ''}
      onAgain={again}
      onDismiss={dismiss}
      onOpenArchive={onOpenArchive}
      menus={[
        <BulkValueMenu
          key="status"
          label="Status"
          choices={workflow.statuses.filter((entry) => !entry.archive).map((entry) => ({ value: entry.name, glyph: entry.glyph }))}
          total={rows.length}
          changes={changes('status')}
          disabled={off}
          onPick={(value) => void set('status', value)}
        />,
        <BulkValueMenu
          key="type"
          label="Type"
          choices={workflow.types.map((entry) => ({ value: entry.name, glyph: entry.glyph }))}
          total={rows.length}
          changes={changes('type')}
          disabled={off}
          onPick={(value) => void set('type', value)}
        />,
        <BulkValueMenu
          key="priority"
          label="Priority"
          choices={workflow.priorities.map((entry) => ({ value: entry.name }))}
          total={rows.length}
          changes={changes('priority')}
          disabled={off}
          onPick={(value) => void set('priority', value)}
        />,
        <BulkTagMenu key="tags" rows={rows} options={tags} disabled={off} onAdd={(tag) => void set('addTags', tag)} onRemove={(tag) => void set('removeTags', tag)} />,
        <BulkParentMenu key="parent" rows={rows} disabled={off} onPick={(id) => void set('parent', id)} onClear={() => void set('parent', '')} onCreate={create} />,
        <BulkLinkMenu key="blockedBy" direction="blockedBy" rows={rows} disabled={off} onAdd={(id) => link('addBlockedBy', id)} onRemove={(id) => link('removeBlockedBy', id)} />,
        <BulkLinkMenu key="blocking" direction="blocking" rows={rows} disabled={off} onAdd={(id) => link('addBlocking', id)} onRemove={(id) => link('removeBlocking', id)} />,
        <BulkArchiveButton key="archive" count={rows.filter(finished).length} total={rows.length} disabled={off} onPick={() => void set('archived', 'true')} />
      ]}
    />
  );
}
