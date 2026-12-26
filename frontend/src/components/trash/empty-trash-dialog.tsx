import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';

type EmptyTrashDialogProps = {
  /** The number of items the trash lists now; the dialog names it. The trigger is off while it is 0. */
  count: number;
  /** Removes the listed items for good. The dialog closes first. */
  onConfirm: () => void;
};

/**
 * Empty trash: the button and the confirmation behind it. It is the one step in the trash that cannot be undone, so the dialog says so
 * and names how many items go; an item deleted after the list was made stays.
 */
export function EmptyTrashDialog({ count, onConfirm }: EmptyTrashDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button appearance="outline" icon={Trash2} disabled={count === 0}>
          Empty trash
        </Button>
      }
      size="sm"
      title="Empty the trash?"
      footer={
        <>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            appearance="danger"
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            Empty trash
          </Button>
        </>
      }
    >
      <Text variant="body">
        This removes the {count} {count === 1 ? 'item' : 'items'} listed here, with attachments, for good. It cannot be undone. Items deleted after this list was made stay.
      </Text>
    </Dialog>
  );
}
