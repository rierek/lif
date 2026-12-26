import { Alert } from '@/components/ui/alert';
import { Text } from '@/components/ui/text';

type TaskNoteProps = {
  /** Why a tick was taken back. */
  error?: string;
  /** Why the boxes are off. */
  off?: string;
  /** The surface under the note: the drawer or a dialog. */
  ground: 'bg-drawer' | 'bg-modal';
};

/** What a host says about the task boxes, under their text. It stays in sight at the foot of the scrolling surface. */
export function TaskNote({ error, off, ground }: TaskNoteProps) {
  if (!error && !off) return null;
  return (
    <div className={`sticky bottom-0 py-1 ${ground}`}>
      {error && <Alert appearance="banner">{error}</Alert>}
      {off && (
        <Text variant="description" data-testid="tasks-off">
          {off}
        </Text>
      )}
    </div>
  );
}
