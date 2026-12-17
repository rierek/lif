import type { Row } from '@/lib/live-store';
import type { BulkOutcome, Created } from './bulk-model';

const BUTTON = 'min-h-8 rounded-sm px-2 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-focus-ring';
const made = (created: Created) => `${created.id} “${created.title}”`;
const items = (n: number) => `${n} item${n === 1 ? '' : 's'}`;

/** What the last bulk write did. A success is a polite live region (it exists before it has text, so it is announced); a refusal or a stop is an alert. */
export function BulkReport({
  outcome,
  rows,
  onAgain,
  onDismiss
}: {
  outcome: BulkOutcome | null;
  rows: readonly Row[];
  onAgain: () => void;
  onDismiss: () => void;
}) {
  const title = (id: string) => rows.find((row) => row.id === id)?.title ?? '';
  const failed = (id: string, message: string) => (
    <li key={id} data-testid="bulk-failure">
      <span className="font-mono text-xs">{id}</span> {title(id)}: {message}
    </li>
  );
  return (
    <div className="basis-full">
      <p role="status" data-testid="bulk-done" className="text-sm">
        {outcome?.kind === 'done' ? (outcome.count === 0 ? 'Nothing to change' : `Changed ${items(outcome.count)}`) : outcome?.kind === 'undone' ? `Undone ${items(outcome.count)}` : ''}
      </p>
      {outcome?.kind === 'undone' && outcome.created && (
        <p data-testid="bulk-created" className="text-sm text-text-muted">
          The new item {made(outcome.created)} was kept.
        </p>
      )}
      {outcome?.kind === 'done' && outcome.created && (
        <p data-testid="bulk-created" className="text-sm text-text-muted">
          Created {made(outcome.created)}.
        </p>
      )}
      {outcome && outcome.kind !== 'done' && outcome.kind !== 'undone' && (
        <div role="alert" data-testid="bulk-problem" className="flex items-start justify-between gap-2 text-sm text-status-danger">
          <div className="min-w-0 wrap-anywhere">
            {outcome.kind === 'refused' && (
              <>
                <p>Nothing was changed.</p>
                <ul>{outcome.failures.map((failure) => failed(failure.id, failure.message))}</ul>
              </>
            )}
            {outcome.kind === 'undo-refused' && (
              <>
                <p>
                  Nothing was undone.
                  {outcome.failures.some((failure) => failure.code === 'CONFLICT') && ' These items changed since the bulk change:'}
                </p>
                <ul>{outcome.failures.map((failure) => failed(failure.id, failure.message))}</ul>
              </>
            )}
            {outcome.kind === 'partial' && (
              <>
                <p>
                  Changed {items(outcome.changed)}, then stopped. {items(outcome.notChanged)} not changed.
                </p>
                <ul>{failed(outcome.stoppedAt.id, outcome.stoppedAt.message)}</ul>
              </>
            )}
            {outcome.kind === 'error' && <p>{outcome.message}</p>}
            {outcome.created && <p data-testid="bulk-created">The new item {made(outcome.created)} exists.</p>}
          </div>
          <span className="flex shrink-0 gap-1">
            {outcome.kind === 'refused' && outcome.again && (
              <button type="button" onClick={onAgain} className={BUTTON}>
                Apply again
              </button>
            )}
            <button type="button" onClick={onDismiss} className={BUTTON}>
              Dismiss
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
