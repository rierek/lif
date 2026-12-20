import { StatusIndicator } from '@/components/ui/status-indicator';
import type { ConnectionState } from '@/lib/connection';
import { useConnectionState } from '@/lib/use-items';

const LABEL: Record<ConnectionState, { text: string; hint: string; tone: 'success' | 'warning' | 'info' }> = {
  live: { text: 'Live', hint: 'The list follows the files as they change.', tone: 'success' },
  stale: { text: 'Stale', hint: 'The list may be out of date. Changes are paused.', tone: 'warning' },
  'read-only': { text: 'Read-only', hint: 'The server refuses changes.', tone: 'info' }
};

/** The one indicator of the live feed. The text names the state; the colour only supports it. */
export function ConnectionIndicator() {
  const state = useConnectionState();
  const { text, hint, tone } = LABEL[state];
  return (
    <span
      role="status"
      data-testid="connection"
      data-state={state}
      title={hint}
      className="ml-auto inline-flex items-center gap-2 text-sm text-text-muted"
    >
      <StatusIndicator tone={tone} />
      {text}
    </span>
  );
}
