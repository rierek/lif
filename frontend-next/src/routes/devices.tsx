import { Suspense, useState } from 'react';
import { DevicePanel } from '@/components/devices/device-panel';
import { RemoveDeviceDialog } from '@/components/devices/remove-device-dialog';
import { Stack } from '@/components/ui/stack';
import type { Device } from '@/lib/devices';
import { lazyPart } from '@/lib/lazy-part';
import { useDevices } from '@/lib/use-devices';
import { usePairing } from '@/lib/use-pairing';

// The dialog brings the QR library: neither loads before "Pair a phone".
const PairDialog = lazyPart(() => import('@/components/devices/pair-dialog').then((m) => m.PairDialog));

/** The Devices page. It loads on first use. */
export function DevicesPage() {
  const devices = useDevices();
  const [removing, setRemoving] = useState<Device>();
  // `undefined` until the first opening: the dialog stays mounted afterwards, so that it gives the focus back.
  const [pairing, setPairing] = useState<boolean>();
  const code = usePairing(pairing === true);
  return (
    <Stack>
      <DevicePanel
        state={devices.state}
        refused={devices.refused}
        onReload={devices.reload}
        onPair={() => {
          PairDialog.retry();
          setPairing(true);
        }}
        onRemove={setRemoving}
        onSignOut={devices.remove}
        onRetry={devices.remove}
      />
      <RemoveDeviceDialog
        name={removing?.name}
        onCancel={() => setRemoving(undefined)}
        onRemove={() => {
          setRemoving(undefined);
          if (removing) void devices.remove(removing);
        }}
      />
      {pairing !== undefined && (
        <Suspense fallback={null}>
          <PairDialog
            open={pairing}
            view={code.view}
            onClose={() => {
              setPairing(false);
              // Also after a pairing: the new phone is in the list.
              void devices.load();
            }}
            onNewCode={code.newCode}
          />
        </Suspense>
      )}
    </Stack>
  );
}
