import { useWaitingCount } from '@/lib/form-copy';
import { Suspense, useEffect, useState } from 'react';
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
  const unsaved = useWaitingCount() > 0;
  const [removing, setRemoving] = useState<Device>();
  // `undefined` until the first opening: the dialog stays mounted afterwards, so that it gives the focus back.
  const [pairing, setPairing] = useState<boolean>();
  const code = usePairing(pairing === true);
  const { state, load } = devices;
  // The page behind the dialog names the new phone too.
  const paired = code.view.step === 'paired';
  useEffect(() => {
    if (paired) void load();
  }, [paired, load]);
  // A removed row takes its button with it: the focus goes to the row that took its place, else to "Pair a phone".
  const [refocus, setRefocus] = useState<{ id: string; row: number }>();
  useEffect(() => {
    if (!refocus || state.status !== 'ready' || state.list.devices.some((device) => device.id === refocus.id)) return;
    const rows = document.querySelectorAll<HTMLElement>('button[aria-label^="Remove "]');
    (rows[Math.min(refocus.row, rows.length - 1)] ?? document.querySelector<HTMLElement>('[data-pair]'))?.focus();
    setRefocus(undefined);
  }, [refocus, state]);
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
        onSignOut={setRemoving}
        onRetry={devices.remove}
      />
      <RemoveDeviceDialog
        unsaved={unsaved}
        device={removing}
        onCancel={() => setRemoving(undefined)}
        onRemove={() => {
          setRemoving(undefined);
          if (!removing) return;
          if (!removing.current && state.status === 'ready') setRefocus({ id: removing.id, row: state.list.devices.filter((device) => !device.current).findIndex((device) => device.id === removing.id) });
          void devices.remove(removing);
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
