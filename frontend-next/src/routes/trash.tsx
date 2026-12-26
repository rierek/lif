import { EmptyTrashDialog } from '@/components/trash/empty-trash-dialog';
import { TrashList } from '@/components/trash/trash-list';
import { PageHeader } from '@/components/shell/page-header';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { useTrash } from '@/lib/use-trash';

/**
 * The Trash page: the deleted items with Restore on each, and Empty trash for good behind a confirmation. Nothing leaves the trash without
 * one of the two. The list is read from the server when the page opens and after each step; the live feed does not carry it. The page
 * loads on first use, with the write documents it needs.
 */
export function TrashPage() {
  const trash = useTrash();
  return (
    <Stack gap={4}>
      <PageHeader title="Trash" keepTitle actions={<EmptyTrashDialog count={trash.items?.length ?? 0} onConfirm={trash.empty} />} />
      <Text variant="description">A deleted item waits here, with its attachments and links, until you restore it or empty the trash.</Text>
      {trash.result && (
        <Text variant="body" role="status" data-testid="trash-result">
          {trash.result}
        </Text>
      )}
      {trash.items && <TrashList entries={trash.items} restoring={trash.restoring} onRestore={trash.restore} />}
    </Stack>
  );
}
