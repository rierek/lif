import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ExternalLink } from '@/components/ui/external-link';
import { List } from '@/components/ui/list';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import type { Device } from '@/lib/devices';
import type { DevicesState } from '@/lib/use-devices';
import { DeviceRow } from './device-row';

const REMOTE_ACCESS = 'https://rierek.github.io/lif/reference/remote-access/';

type DevicePanelProps = {
  /** The device list: loading, failed or ready. */
  state: DevicesState;
  /** The device whose Remove or Sign out failed; the panel says it and offers another try. */
  refused?: Device;
  /** "Try again" after the list could not be loaded. */
  onReload: () => void;
  /** Opens the pairing dialog. */
  onPair: () => void;
  /** "Remove" on another device; the host asks first. */
  onRemove: (device: Device) => void;
  /** "Sign out" on this device's own row. */
  onSignOut: (device: Device) => void;
  /** "Try again" after a failed step: it repeats at once. */
  onRetry: (device: Device) => void;
};

/** The Devices page: who is signed in to this server, and the way to pair a phone or to lock one out. */
export function DevicePanel({ state, refused, onReload, onPair, onRemove, onSignOut, onRetry }: DevicePanelProps) {
  const list = state.status === 'ready' ? state.list : undefined;
  const manages = list?.access === 'token' && list.canManage;
  const alone = (list?.devices.length ?? 0) <= 1;
  // Two rows of one name are told apart by the way they signed in.
  const shared = (name: string) => (list?.devices.filter((device) => device.name === name).length ?? 0) > 1;
  const pair = (
    <Button appearance="primary" data-pair onClick={onPair}>
      Pair a phone
    </Button>
  );
  return (
    <Stack gap={4}>
      <PageHeader title="Devices" keepTitle actions={manages && !alone ? pair : undefined} />
      {state.status === 'failed' && (
        <Alert appearance="banner" actions={<Button appearance="outline" onClick={onReload}>Try again</Button>}>
          The devices could not be loaded.
        </Alert>
      )}
      {refused && (
        <Alert
          appearance="banner"
          actions={
            <Button appearance="outline" onClick={() => onRetry(refused)}>
              Try again
            </Button>
          }
        >
          {refused.current ? 'This device is still signed in.' : `${refused.name} was not removed.`}
        </Alert>
      )}
      {list?.access === 'open' && (
        <EmptyState
          message="This server answers only on this computer. To use lif on a phone, start it for remote access."
          link={{ href: REMOTE_ACCESS, label: 'Remote access' }}
        />
      )}
      {list?.access === 'token' && (
        <>
          <List label="Signed-in devices">
            {list.devices.map((device) => (
              <DeviceRow
                key={device.id}
                name={device.name}
                lastUsed={device.lastUsed}
                connected={device.connected}
                note={[device.manager ? 'signed in with the access token' : shared(device.name) && 'paired with a code', device.current && 'this device'].filter(Boolean).join(', ') || undefined}
                action={
                  device.current ? (
                    !list.canManage && (
                      <Button appearance="outline" onClick={() => onSignOut(device)}>
                        Sign out
                      </Button>
                    )
                  ) : (
                    <Button appearance="outline" aria-label={`Remove ${device.name}`} onClick={() => onRemove(device)}>
                      Remove
                    </Button>
                  )
                }
              />
            ))}
          </List>
          {!list.canManage && <Text variant="description">Devices are managed on the computer that signed in with the access token.</Text>}
          {manages && alone && <EmptyState message="No phone is paired yet." actions={pair} />}
          {manages && !alone && <Text variant="description">A paired phone stays signed in for 30 days after its last use.</Text>}
          {!list.persistent && (
            <>
              <Text variant="description">Paired phones must pair again after each restart of the server.</Text>
              <ExternalLink href={REMOTE_ACCESS}>Remote access</ExternalLink>
            </>
          )}
        </>
      )}
    </Stack>
  );
}
