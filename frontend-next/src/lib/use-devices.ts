import { useCallback, useEffect, useState } from 'react';
import { listDevices, removeDevice, signOut, SignOutRefused, type Device, type DeviceList } from '@/lib/devices';
import { askSignOut, markSignedOut } from '@/lib/form-copy';
import { apiUrl } from '@/lib/paths';

export type DevicesState = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; list: DeviceList };

/** The device list of the Devices page with Remove and Sign out. A step that fails names its device and can be tried again. */
export function useDevices() {
  const [state, setState] = useState<DevicesState>({ status: 'loading' });
  const [refused, setRefused] = useState<Device>();

  const load = useCallback(
    () =>
      listDevices().then(
        (list) => setState({ status: 'ready', list }),
        () => setState({ status: 'failed' })
      ),
    []
  );
  useEffect(() => void load(), [load]);

  const reload = () => {
    setState({ status: 'loading' });
    void load();
  };
  /** The device that asks signs out as a browser; another one is removed by its ID. */
  const remove = async (device: Device) => {
    setRefused(undefined);
    try {
      if (device.current) {
        askSignOut(true);
        await signOut();
        // The next person in this tab is shown nothing of what was typed.
        markSignedOut();
        location.assign(apiUrl(''));
      } else {
        await removeDevice(device.id);
        await load();
      }
    } catch (error) {
      // Without an answer the server may have signed this device out: the flag stays, and a later 401 writes the mark.
      if (error instanceof SignOutRefused) askSignOut(false);
      setRefused(device);
    }
  };
  return { state, refused, load, reload, remove };
}
