import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { DISABLED_TEXT } from '@/components/item-edit/write-notice';
import type { Row } from '@/lib/live-store';
import { useConnectionState } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { BulkReport } from './bulk-report';
import { FieldAction } from './field-action';
import { LinkAction } from './link-action';
import { ParentAction } from './parent-action';
import { TagAction } from './tag-action';
import { useBulkRun, type Build, type Create } from './use-bulk-run';

const BUSY_TEXT = 'A bulk change is being written.';

interface Bulk {
  /** The checked rows the list shows. */
  rows: readonly Row[];
  /** Why the actions are off (stale connection, read-only server, a write running), or `null`. */
  off: string | null;
  /** The part of `off` that lasts: the connection. A write running ends by itself, so a field that holds the focus stays enabled. */
  reason: string | null;
  defaultPriority: string;
  run: (build: Build, create?: Create) => Promise<void>;
}
const BulkContext = createContext<Bulk | null>(null);
export function useBulk(): Bulk {
  const bulk = useContext(BulkContext);
  if (!bulk) throw new Error('useBulk outside of the BulkBar');
  return bulk;
}

/**
 * The bar above the list while rows are checked: the count, Clear, the field actions and what the last write did.
 * `rows` are the checked rows the list shows. A change can move the rows out of the view (a filter on the old value): the page then
 * checks none, and the bar stays, with the result and Undo, while `onKeep(true)` says a write runs or there is something to show or undo (the push of the list can remove the rows before the answer of the write arrives).
 */
export function BulkBar({ rows, onClear, onKeep }: { rows: readonly Row[]; onClear: () => void; onKeep: (keep: boolean) => void }) {
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const { busy, outcome, run, again, dismiss, undo } = useBulkRun(rows);
  const count = useRef<HTMLSpanElement>(null);
  useEffect(() => onKeep(busy || outcome !== null || undo !== null), [onKeep, busy, outcome, undo]);
  // A button that removes itself would drop the focus to the page: the count takes it first.
  const focusCount = () => count.current?.focus();
  const onAgain = () => {
    focusCount();
    void again();
  };
  const onDismiss = () => {
    focusCount();
    dismiss();
  };
  const reason = connection === 'live' ? null : DISABLED_TEXT[connection];
  const off = reason ?? (busy ? BUSY_TEXT : null);
  const bulk = useMemo(() => ({ rows, off, reason, defaultPriority: workflow.defaults.priority, run }), [rows, off, reason, workflow, run]);
  return (
    <section
      aria-label="Bulk changes"
      data-testid="bulk-bar"
      className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-border bg-inset px-3 py-2 text-sm text-text"
    >
      <span ref={count} tabIndex={-1} data-testid="bulk-count" className="font-medium outline-none">
        {rows.length} selected
      </span>
      <button
        type="button"
        onClick={onClear}
        className="min-h-8 rounded-sm px-2 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring"
      >
        Clear
      </button>
      {undo && (
        <button
          type="button"
          data-testid="bulk-undo"
          aria-disabled={off !== null || undefined}
          title={off ?? undefined}
          onClick={() => {
            if (off !== null) return;
            focusCount();
            void undo();
          }}
          className="min-h-8 rounded-sm px-2 underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
        >
          Undo
        </button>
      )}
      {rows.length > 0 && (
        <BulkContext.Provider value={bulk}>
          <FieldAction field="status" label="Status" entries={workflow.statuses.filter((entry) => !entry.archive)} />
          <FieldAction field="type" label="Type" entries={workflow.types} />
          <FieldAction field="priority" label="Priority" entries={workflow.priorities} />
          <TagAction field="addTags" label="Add tag" />
          <TagAction field="removeTags" label="Remove tag" />
          <ParentAction />
          <LinkAction direction="blockedBy" label="Blocked by" />
          <LinkAction direction="blocking" label="Blocking" />
        </BulkContext.Provider>
      )}
      {reason && (
        <span data-testid="bulk-blocked" className="text-xs text-text-muted">
          {reason}
        </span>
      )}
      <BulkReport outcome={outcome} rows={rows} onAgain={onAgain} onDismiss={onDismiss} />
    </section>
  );
}
