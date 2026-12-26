import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useRef } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import type { Device } from '@/lib/devices';

type RemoveDeviceDialogProps = {
  /** The device to sign out; `undefined`: the dialog is closed. The device that asks signs itself out. */
  device?: Pick<Device, 'name' | 'manager' | 'current'>;
  /** This device holds typed text that was not saved: signing it out deletes it, and the question says so. */
  unsaved?: boolean;
  /** Cancel, Escape and the close button. */
  onCancel: () => void;
  /** "Remove" or "Sign out": the host signs the device out. */
  onRemove: () => void;
};

/** Asks before a device is signed out: getting back in takes a new code or the access token. The focus starts on Cancel. */
export function RemoveDeviceDialog({ device, unsaved = false, onCancel, onRemove }: RemoveDeviceDialogProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  const action = device?.current ? 'Sign out' : 'Remove';
  return (
    <Dialog
      open={device !== undefined}
      onOpenChange={(open) => !open && onCancel()}
      size="sm"
      title={device?.current ? 'Sign out?' : `Remove ${device?.name}?`}
      initialFocus={cancel}
      footer={
        <>
          <Button ref={cancel} onClick={onCancel}>
            Cancel
          </Button>
          <Button appearance="danger" onClick={onRemove}>
            {action}
          </Button>
        </>
      }
    >
      <Text variant="body" render={<DialogPrimitive.Description />}>
        {device?.current ? `You need a new code from your computer to sign in again.${unsaved ? ' Unsaved text on this device is deleted.' : ''}` : `It is signed out at once and must ${device?.manager ? 'sign in' : 'pair'} again.`}
      </Text>
    </Dialog>
  );
}
