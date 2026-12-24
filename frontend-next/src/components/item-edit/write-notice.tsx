import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import type { WriteView } from '@/lib/item-write';
import { FIELD_LABELS } from './conflict-banner-model';

type WriteNoticeProps = {
  /** The write state of the item: a refused write (`failed`) or an item that left the list under a change (`gone`) shows; any other state nothing. */
  view: WriteView;
  /** Dismiss: the message goes (and with `gone` the change). */
  onDismiss: () => void;
};

/**
 * What the person must read about a write: the server's message for a refused write (the stored values show again), or that the item left
 * the list while a change was pending, with that change as text to copy. Dismiss closes it.
 */
export function WriteNotice({ view, onDismiss }: WriteNoticeProps) {
  if (view.state !== 'failed' && view.state !== 'gone') return null;
  const dismiss = (
    <Button appearance="outline" onClick={onDismiss}>
      Dismiss
    </Button>
  );
  if (view.state === 'failed') {
    return (
      <Alert appearance="banner" heading={view.unanswered ? 'No answer from the server.' : 'The change was not saved.'} actions={dismiss} data-testid="write-notice">
        {view.unanswered ? 'The change may have been saved.' : view.message}
      </Alert>
    );
  }
  return (
    <Alert appearance="banner" heading="This item left the list (deleted or archived on disk). Your change was not saved." actions={dismiss} data-testid="write-notice">
      <ul className="grid select-text">
        {Object.entries(view.patch).map(([field, value]) => (
          <li key={field} data-testid="gone-change">
            <Text variant="description">{FIELD_LABELS[field] ?? field}: </Text>
            {Array.isArray(value) ? value.join(', ') : String(value ?? '')}
          </li>
        ))}
      </ul>
    </Alert>
  );
}
