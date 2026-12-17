import type { ConnectionState } from '@/lib/connection';
import { cn } from '@/lib/utils';
import { useConnectionState } from '@/lib/use-items';

const LABEL: Record<ConnectionState, { text: string; hint: string; dot: string }> = {
  live: { text: 'Live', hint: 'The list follows the files as they change.', dot: 'bg-status-success' },
  stale: { text: 'Stale', hint: 'The list may be out of date. Changes are paused.', dot: 'bg-status-warning' },
  'read-only': { text: 'Read-only', hint: 'The server refuses changes.', dot: 'bg-status-info' }
};

/** The one indicator of the live feed. The text names the state; the colour only supports it. */
export function ConnectionIndicator() {
  const state = useConnectionState();
  const { text, hint, dot } = LABEL[state];
  return (
    <span
      role="status"
      data-testid="connection"
      data-state={state}
      title={hint}
      className="ml-auto inline-flex items-center gap-2 text-sm text-text-muted"
    >
      <span aria-hidden className={cn('size-2 rounded-full', dot)} />
      {text}
    </span>
  );
}
