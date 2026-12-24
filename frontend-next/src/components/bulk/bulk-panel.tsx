import { Undo2 } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import type { BulkOutcome, Created } from './bulk-model';

type BulkPanelProps = {
  /** How many items are checked; with none the bar keeps only what the last change did. */
  count: number;
  /** Why the changes are off (a stale or refused connection). The bar says it. */
  reason?: string | null;
  /** A write is running: Undo waits. */
  busy?: boolean;
  /** Uncheck every item and close the bar. */
  onClear: () => void;
  /** With this, the last change can be taken back. */
  onUndo?: () => void;
  /** What the last change did. */
  outcome: BulkOutcome | null;
  /** The title of an item by its ID, for the lines of a refusal. */
  titleOf: (id: string) => string;
  /** Repeats a change that the server refused for a conflict. */
  onAgain: () => void;
  /** Takes the message of a refusal or a stop away. */
  onDismiss: () => void;
  /** The menus of the fields. */
  children?: ReactNode;
};

const items = (n: number) => `${n} item${n === 1 ? '' : 's'}`;
const made = (created: Created) => `${created.id} “${created.title}”`;

/**
 * The frame of the bulk bar above the list: the count, Clear, Undo, the menus, and what the last change did. A success is a polite status
 * (the line is there before its text, so it is announced); a refusal or a stop is an alert that names what happened to each item. A button
 * that goes away with its press hands the focus to the count first.
 */
export function BulkPanel({ count, reason = null, busy = false, onClear, onUndo, outcome, titleOf, onAgain, onDismiss, children }: BulkPanelProps) {
  const counter = useRef<HTMLSpanElement>(null);
  const keep = (action: () => void) => () => {
    counter.current?.focus();
    action();
  };
  const off = reason ?? (busy ? 'A bulk change is being written.' : null);
  const failed = ({ id, message }: { id: string; message: string }) => (
    <li key={id} data-testid="bulk-failure">
      <Text variant="id" tone="dim">
        {id}
      </Text>{' '}
      {titleOf(id)}: {message}
    </li>
  );
  return (
    <section aria-label="Bulk changes" data-testid="bulk-bar" className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-inset px-3 py-2 text-sm text-text">
      <span ref={counter} tabIndex={-1} data-testid="bulk-count" className="font-semibold outline-none">
        {count} selected
      </span>
      <Button appearance="link" size="small" onClick={onClear}>
        Clear
      </Button>
      {onUndo && (
        <Button appearance="link" size="small" icon={Undo2} data-testid="bulk-undo" title={off ?? undefined} aria-disabled={off !== null || undefined} onClick={off === null ? keep(onUndo) : undefined}>
          Undo
        </Button>
      )}
      {count > 0 && children}
      {reason !== null && (
        <Text variant="meta" data-testid="bulk-blocked">
          {reason}
        </Text>
      )}
      {/* Always there, so its status line is announced; empty, it takes no row of its own. */}
      <div className={outcome === null ? '-mt-2 grid basis-full' : 'grid basis-full gap-1'}>
        <Text variant="body" role="status" data-testid="bulk-done">
          {outcome?.kind === 'done' && (outcome.count === 0 ? 'Nothing to change' : `Changed ${items(outcome.count)}`)}
          {outcome?.kind === 'undone' && `Undone ${items(outcome.count)}`}
        </Text>
        {outcome?.created && (outcome.kind === 'done' || outcome.kind === 'undone') && (
          <Text variant="description" data-testid="bulk-created">
            {outcome.kind === 'done' ? `Created ${made(outcome.created)}.` : `The new item ${made(outcome.created)} was kept.`}
          </Text>
        )}
        {outcome && outcome.kind !== 'done' && outcome.kind !== 'undone' && (
          <div data-testid="bulk-problem" className="flex items-start justify-between gap-3">
            <div className="grid min-w-0 gap-1 wrap-anywhere">
              <Alert>
                {outcome.kind === 'refused' && 'Nothing was changed.'}
                {outcome.kind === 'undo-refused' && `Nothing was undone.${outcome.failures.some((failure) => failure.code === 'CONFLICT') ? ' These items changed since the bulk change:' : ''}`}
                {outcome.kind === 'partial' && `Changed ${items(outcome.changed)}, then stopped. ${items(outcome.notChanged)} not changed.`}
                {outcome.kind === 'error' && outcome.message}
              </Alert>
              {outcome.kind !== 'error' && (
                <ul className="ml-5.5 grid max-h-40 gap-0.5 overflow-y-auto">{outcome.kind === 'partial' ? failed(outcome.stoppedAt) : outcome.failures.map(failed)}</ul>
              )}
              {outcome.created && (
                <Text variant="description" data-testid="bulk-created">
                  The new item {made(outcome.created)} exists.
                </Text>
              )}
            </div>
            <span className="flex shrink-0 gap-3">
              {outcome.kind === 'refused' && outcome.again && (
                <Button appearance="link" size="small" onClick={keep(onAgain)}>
                  Apply again
                </Button>
              )}
              <Button appearance="link" size="small" onClick={keep(onDismiss)}>
                Dismiss
              </Button>
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
