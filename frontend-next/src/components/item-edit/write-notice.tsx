import { FIELD_LABELS } from '@/components/item-edit/conflict-banner-model';
import type { DisabledReason } from '@/lib/use-item-write';
import type { WriteView } from '@/lib/item-write';

/** Why a control is off: the reasons of `useItemWrite`, and a save of this item that is still running. */
export type OffReason = Exclude<DisabledReason, null> | 'saving';

/** The one text per reason, for the controls of the fields and for Complete and Scrap. The connection texts are those of the indicator. */
export const DISABLED_TEXT: Record<OffReason, string> = {
  'read-only': 'The server refuses changes.',
  stale: 'The list may be out of date. Changes are paused.',
  'not-live': 'This item is not in the list (archived or deleted), so it cannot be changed here.',
  conflict: 'This item changed on disk. Choose Reload or Keep mine first.',
  saving: 'A change to this item is being saved.'
};

/** The text of a control's tooltip while it is off, or `null` when it is on. */
export const disabledText = (reason: OffReason | null): string | null => (reason === null ? null : DISABLED_TEXT[reason]);

const BOX = 'mb-4 flex items-start justify-between gap-2 rounded-md border border-status-danger bg-status-danger-soft p-3 text-sm text-text';
const DISMISS = 'shrink-0 rounded-sm text-xs underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring';

const shown = (value: unknown) => (Array.isArray(value) ? value.join(', ') : String(value ?? ''));

/** The reason a control is off as text for assistive technology: the control names it with `aria-describedby`. */
export const ReasonText = ({ id, text }: { id: string; text: string }) => (
  <span id={id} className="sr-only">
    {text}
  </span>
);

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
              <span className="text-text-muted">{FIELD_LABELS[field] ?? field}: </span>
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
