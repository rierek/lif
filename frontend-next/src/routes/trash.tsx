import { useCallback, useEffect, useState } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { BUTTON } from '@/components/find/styles';
import { emptyTrash, loadTrash, lostLinksText, restoreItem, type TrashedItem } from '@/lib/trash';

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The deleted items: Restore each, or Empty trash for good. Nothing leaves the trash without one of the two. */
export default function TrashPage() {
  const [items, setItems] = useState<TrashedItem[] | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const reload = useCallback(async () => {
    try {
      setItems(await loadTrash());
    } catch (e) {
      setItems([]);
      setResult(`Could not load the trash: ${message(e)}`);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const restore = async (item: TrashedItem) => {
    try {
      const { title, lost } = await restoreItem(item.id);
      setResult(lost.length ? `Restored ${title}. Could not put back ${lostLinksText(lost)}.` : `Restored ${title}.`);
    } catch (e) {
      setResult(`Could not restore ${item.title}: ${message(e)}`);
    }
    await reload();
  };

  const empty = async () => {
    setConfirming(false);
    try {
      const n = await emptyTrash();
      setResult(`Removed ${n} ${n === 1 ? 'item' : 'items'} for good.`);
    } catch (e) {
      setResult(`Could not empty the trash: ${message(e)}`);
    }
    await reload();
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="flex items-center gap-3">
        <h1 className="flex-1 text-xl font-semibold">Trash</h1>
        <button type="button" className={BUTTON} disabled={!items?.length} onClick={() => setConfirming(true)}>
          Empty trash
        </button>
      </div>
      <p className="text-sm text-text-muted">A deleted item waits here, with its attachments and links, until you restore it or empty the trash.</p>
      {result && (
        <p role="status" data-testid="trash-result" className="rounded-md border border-border p-3 text-sm">
          {result}
        </p>
      )}
      {items?.length === 0 && <p className="text-text-muted">The trash is empty.</p>}
      {!!items?.length && (
        <ul aria-label="Trashed items" className="flex flex-col divide-y divide-border rounded-md border border-border">
          {items.map((item) => (
            <li key={item.id} data-testid="trashed-item" className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="break-words font-medium">{item.title}</div>
                <div className="text-sm text-text-muted">
                  <span className="font-mono">{item.id}</span> · {item.type} · deleted {when.format(new Date(item.deletedAt))}
                </div>
              </div>
              <button type="button" className={BUTTON} onClick={() => restore(item)}>
                Restore
                <span className="sr-only"> {item.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        size="sm"
        // z-40, like the drawer: the dialog fills a phone, and the bottom navigation (z-10) must not lie over its buttons.
        className="z-40"
        title="Empty the trash?"
        description={`This removes ${items?.length ?? 0} ${items?.length === 1 ? 'item' : 'items'}, with attachments, for good. It cannot be undone.`}
        footer={
          <>
            <button type="button" className={BUTTON} onClick={() => setConfirming(false)}>
              Cancel
            </button>
            <button type="button" className={BUTTON} onClick={empty}>
              Empty trash
            </button>
          </>
        }
      />
    </div>
  );
}
