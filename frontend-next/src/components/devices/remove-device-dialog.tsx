import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useRef } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';

type RemoveDeviceDialogProps = {
  /** The name of the device to remove; `undefined`: the dialog is closed. */
  name?: string;
  /** Cancel, Escape and the close button. */
  onCancel: () => void;
  /** "Remove": the host signs the device out. */
  onRemove: () => void;
};

/** Asks before a device is signed out: it must pair again. The focus starts on Cancel. */
export function RemoveDeviceDialog({ name, onCancel, onRemove }: RemoveDeviceDialogProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={name !== undefined}
      onOpenChange={(open) => !open && onCancel()}
      size="sm"
      title={`Remove ${name}?`}
      initialFocus={cancel}
      footer={
        <>
          <Button ref={cancel} onClick={onCancel}>
            Cancel
          </Button>
          <Button appearance="danger" onClick={onRemove}>
            Remove
          </Button>
        </>
      }
    >
      <Text variant="body" render={<DialogPrimitive.Description />}>
        It is signed out at once and must pair again.
      </Text>
    </Dialog>
  );
}
