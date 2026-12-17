import type { DisabledReason } from '@/lib/use-item-write';
import type { WriteView } from '@/lib/item-write';

/** The tooltip of a control that is off, by the reason. */
export const DISABLED_TEXT: Record<Exclude<DisabledReason, null>, string> = {
  'read-only': 'The server refuses changes: this view is read-only.',
  stale: 'The list may be out of date; changes wait until it is live again.',
  'not-live': 'This item is not in the list (archived or deleted), so it cannot be changed here.',
  conflict: 'This item changed on disk. Choose Reload or Keep mine first.'
};

/** The text of a control's tooltip while it is off, or `null` when it is on. */
export const disabledText = (reason: DisabledReason): string | null => (reason === null ? null : DISABLED_TEXT[reason]);

const BOX = 'mb-4 flex items-start justify-between gap-2 rounded-md border border-status-danger bg-status-danger-soft p-3 text-sm text-text';
const DISMISS = 'shrink-0 rounded-sm text-xs underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring';

const shown = (value: unknown) => (Array.isArray(value) ? value.join(', ') : String(value ?? ''));

/** What the person must read below the header: a refused write, or the loss of the item under a pending change. The stored value shows again; Dismiss closes the message. */
export function WriteNotice({ view, onDismiss }: { view: WriteView; onDismiss: () => void }) {
  if (view.state === 'failed') {
    return (
      <p role="alert" data-testid="write-notice" className={BOX}>
        <span className="min-w-0 wrap-anywhere">{view.message}</span>
        <button type="button" onClick={onDismiss} className={DISMISS}>
          Dismiss
        </button>
      </p>
    );
  }
  if (view.state !== 'gone') return null;
  return (
    <div role="alert" data-testid="write-notice" className={BOX}>
      <div className="min-w-0 wrap-anywhere">
        <p>This item left the list (deleted or archived on disk). Your change was not saved.</p>
        <ul className="mt-2 select-text">
          {Object.entries(view.patch).map(([field, value]) => (
            <li key={field} data-testid="gone-change">
              <span className="text-text-muted">{field}: </span>
              {shown(value)}
            </li>
          ))}
        </ul>
      </div>
      <button type="button" onClick={onDismiss} className={DISMISS}>
        Dismiss
      </button>
    </div>
  );
}
