import { useCallback, useEffect, useRef, useState } from 'react';
import { BUTTON } from '@/components/find/styles';
import { lostLinksText, restoreItem } from '@/lib/trash';
import { TRASHED_EVENT, type TrashedNotice } from '@/lib/trash-notice';
import { Surface } from '@/components/ui/surface';

/** How long the notice stays. */
const SHOWN_MS = 10_000;

type Notice = { kind: 'moved'; item: TrashedNotice } | { kind: 'text'; text: string };

/**
 * The notice after a delete: 'Moved <title> to the trash.' with Undo, fixed at the bottom of the window and not modal.
 * It opens on `showTrashed` and closes after ten seconds; Undo restores the item and says what came back.
 */
export function TrashUndo() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const open = useCallback((next: Notice) => {
    clearTimeout(timer.current);
    setNotice(next);
    timer.current = setTimeout(() => setNotice(null), SHOWN_MS);
  }, []);

  useEffect(() => {
    const onTrashed = (e: Event) => open({ kind: 'moved', item: (e as CustomEvent<TrashedNotice>).detail });
    window.addEventListener(TRASHED_EVENT, onTrashed);
    return () => {
      window.removeEventListener(TRASHED_EVENT, onTrashed);
      clearTimeout(timer.current);
    };
  }, [open]);

  const undo = async (item: TrashedNotice) => {
    // A second click while the request runs would fail with 'not found' and hide the success.
    if (busy) return;
    setBusy(true);
    try {
      const { title, lost } = await restoreItem(item.id);
      open({ kind: 'text', text: lost.length ? `Restored ${title}. Could not put back ${lostLinksText(lost)}.` : `Restored ${title}.` });
    } catch (e) {
      open({ kind: 'text', text: `Could not restore ${item.title}: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  };

  // The live region is always in the page, so a screen reader announces the text that arrives in it.
  return (
    <div
      role="status"
      data-testid="trash-undo"
      className="pointer-events-none fixed inset-x-3 bottom-20 z-20 mx-auto max-w-md md:bottom-4"
    >
      {notice && (
        <Surface level="tile" className="pointer-events-auto flex items-center gap-3 rounded-lg border border-border-strong p-3 text-sm shadow-lg">
          <p className="min-w-0 flex-1 break-words">{notice.kind === 'moved' ? `Moved ${notice.item.title} to the trash.` : notice.text}</p>
          {notice.kind === 'moved' && (
            <button type="button" className={BUTTON} disabled={busy} onClick={() => undo(notice.item)}>
              Undo
            </button>
          )}
        </Surface>
      )}
    </div>
  );
}
