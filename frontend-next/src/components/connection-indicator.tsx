import { StatusIndicator } from '@/components/ui/status-indicator';
import { WRITES_OFF, type ConnectionState } from '@/lib/connection';
import { useConnectionState, useStoreLoaded } from '@/lib/use-items';

const LABEL: Record<ConnectionState, { text: string; hint: string; tone: 'success' | 'warning' | 'info' }> = {
  live: { text: 'Live', hint: 'The list follows the files as they change.', tone: 'success' },
  stale: { text: 'Reconnecting…', hint: WRITES_OFF.stale, tone: 'warning' },
  'read-only': { text: 'Read-only', hint: WRITES_OFF['read-only'], tone: 'info' }
};

/** The one indicator of the live feed. The text names the state; the colour only supports it. */
export function ConnectionIndicator() {
  const state = useConnectionState();
  const loaded = useStoreLoaded();
  const { text, hint, tone } = LABEL[state];
  const connecting = state === 'stale' && !loaded;
  return (
    <span
      role="status"
      data-testid="connection"
      data-state={state}
      // Before the first rows there is no list that could be old, and nothing to connect again.
      title={connecting ? 'Waiting for lif-serve.' : hint}
      className="ml-auto inline-flex items-center gap-2 text-sm text-text-muted"
    >
      <StatusIndicator tone={tone} />
      {connecting ? 'Connecting…' : text}
    </span>
  );
}
