import { useEffect, useRef, useState } from 'react';
import { Toast } from '@/components/ui/toast';
import { arrived } from '@/lib/arrived';
import { focusLost } from '@/lib/focus-back';
import { lostLinksText, restoreItem, trashFailure } from '@/lib/trash';
import { focusList } from '@/lib/use-return-focus';

type TrashNoticeProps = {
  /** The item that was just moved into the trash. `failed`: what the server says of a later step of the delete, shown instead of the plain sentence. */
  item: { id: string; title: string; failed?: string };
  /** The time is up, or Dismiss was pressed. */
  onClose: () => void;
  /** Undo failed after another message had taken the place of this one: the host says it. */
  onFailed: (message: string) => void;
};

/**
 * The message after a delete: "Moved “title” to the trash." with Undo, in the bottom corner for ten seconds. Undo restores the item,
 * and the message then says what came back and which links could not be put back; that message goes after ten seconds too, and the
 * focus goes to the list. The host mounts one notice per delete (a new `key`), so the time starts again with each.
 */
export function TrashNotice({ item, onClose, onFailed }: TrashNoticeProps) {
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);

  const undo = async () => {
    // A second press while the request runs would fail with "not found" and hide the success.
    if (busy) return;
    setBusy(true);
    try {
      const { title, lost } = await restoreItem(item.id);
      setResult(lost.length > 0 ? `Restored “${title}”. Could not put back ${lostLinksText(lost)}.` : `Restored “${title}”.`);
      // The Undo button that had the focus is gone with this render: a lost focus goes back to the list, to the row once it is there.
      // With `u` the focus stayed where the person is. A list that is empty meanwhile has no table to take it.
      void arrived(item.id).then(() =>
        requestAnimationFrame(() => {
          if (focusLost()) focusList(item.id);
        })
      );
    } catch (error) {
      const failure = trashFailure(`restore “${item.title}”`, error);
      if (shown.current) setResult(failure);
      else onFailed(failure);
    } finally {
      setBusy(false);
    }
  };

  return result === null ? (
    <Toast message={item.failed ?? `Moved “${item.title}” to the trash.`} onUndo={undo} undoing={busy} onDismiss={onClose} />
  ) : (
    <Toast message={result} onDismiss={onClose} />
  );
}
