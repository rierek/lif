import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import type { WriteView } from '@/lib/item-write';
import type { ItemPatch } from '@/lib/live-store';
import { FIELD_LABELS } from './conflict-banner-model';
import { SAVED_IN_PART } from './form-state';

type WriteNoticeProps = {
  /** The write state of the item: a refused write or one done in part (`failed`) or an item that left the list under a change (`gone`) shows; any other state nothing. */
  view: WriteView;
  /** Dismiss: the message goes (and with `gone` the change). */
  onDismiss: () => void;
};

/** The pending change as name and value, one line each: an extra key stands under its own name. */
function changes({ setExtra = [], unsetExtra = [], ...fields }: ItemPatch): [string, string][] {
  return [
    ...Object.entries(fields).map(([field, value]): [string, string] => [FIELD_LABELS[field] ?? field, Array.isArray(value) ? value.join(', ') : String(value ?? '')]),
    ...(setExtra ?? []).map(({ key, value }): [string, string] => [key, value]),
    ...(unsetExtra ?? []).map((key): [string, string] => [key, 'removed'])
  ];
}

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
      <Alert appearance="banner" heading={view.unanswered ? 'No answer from the server.' : view.inPart ? SAVED_IN_PART : 'The change was not saved.'} actions={dismiss} data-testid="write-notice">
        {view.unanswered ? 'The change may have been saved.' : view.message}
      </Alert>
    );
  }
  return (
    <Alert appearance="banner" heading="This item left the list (deleted or archived on disk). Your change was not saved." actions={dismiss} data-testid="write-notice">
      <ul className="grid select-text">
        {changes(view.patch).map(([name, value]) => (
          <li key={name} data-testid="gone-change" className="whitespace-pre-wrap wrap-anywhere">
            <Text variant="description">{name}: </Text>
            {value}
          </li>
        ))}
      </ul>
    </Alert>
  );
}
