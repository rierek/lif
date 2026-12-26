import { useRef } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { useItemDelete } from '@/lib/use-item-delete';
import { DeleteImpact } from './delete-impact';

type ItemDeleteDialogProps = {
  /** The item to delete. The dialog is open while it is mounted: the host mounts it for one delete and unmounts it on `onClose`. */
  id: string;
  /** Cancel, Escape, the Close button or a press outside: nothing was deleted. */
  onClose: () => void;
  /** The server moved the item into the trash. The host closes the dialog, puts the focus where it belongs and may offer Undo. */
  onDeleted: (item: { id: string; title: string }) => void;
};

/**
 * Delete of one item. It asks the server once for what the delete changes (the item, the items that link to it, its attachments) and for
 * the etag, names all of it, and sends `deleteItem` with that etag: the item, its attachments and the links to it go to the trash, and
 * Restore brings them back. A conflict keeps the dialog open, says so and asks the server again. Cancel has the focus first.
 */
export function ItemDeleteDialog({ id, onClose, onDeleted }: ItemDeleteDialogProps) {
  const { info, error, conflict, busy, confirm } = useItemDelete(id, onDeleted);
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Delete item"
      size="sm"
      description={info ? 'The item and its attachments move to the trash; you can restore them there.' : undefined}
      initialFocus={cancel}
      footer={
        <>
          <Button ref={cancel} onClick={onClose}>
            Cancel
          </Button>
          <Button appearance="danger" disabled={!info || busy} onClick={confirm}>
            Move to trash
          </Button>
        </>
      }
    >
      <Stack gap={4}>
        {!info && !error && (
          <Text variant="body" role="status" data-testid="delete-loading">
            Loading what this delete changes…
          </Text>
        )}
        {info && <DeleteImpact title={info.title} id={info.id} path={info.path} links={info.incomingLinks} attachments={info.attachments} />}
        {(conflict || error) && <Alert data-testid="delete-alert">{conflict ? 'This item changed on disk. Check the list again before you delete.' : error}</Alert>}
      </Stack>
    </Dialog>
  );
}
