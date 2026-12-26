import { useRouter, type HistoryState } from '@tanstack/react-router';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { DiscardChangesDialog } from '@/components/ui/discard-changes-dialog';
import { PageNotice } from '@/components/ui/page-notice';
import { requestEdit } from '@/lib/edit-request';
import { type ItemCopy, NEW, type NewCopy, readCopy, removeCopy } from '@/lib/form-copy';
import { OPENED_HERE } from '@/lib/history';
import { useSnapshot, useStoreLoaded } from '@/lib/use-items';
import type { ViewSearch } from '@/lib/view-url';

/** The text a person typed, for the clipboard: what an item that is gone still holds. */
const typed = ({ patch, text }: ItemCopy) => [patch.title, text?.draft, ...(patch.setExtra ?? []).map((entry) => `${entry.key}: ${entry.value}`)].filter(Boolean).join('\n\n');

/**
 * The notice of unsaved text whose form is not open: "Open" brings the form back, "Discard" asks first, as the form does. An item
 * that is gone has no form; its text can be copied.
 */
export function FormCopyNotice({ id }: { id: string }) {
  const router = useRouter();
  const loaded = useStoreLoaded();
  const { rows } = useSnapshot();
  const [asking, setAsking] = useState(false);
  const stored = readCopy<ItemCopy | NewCopy>(id);
  if (!stored || !loaded) return null;
  const item = id === NEW ? undefined : (stored as ItemCopy);
  const title = item ? (rows.get(id)?.title ?? item.title) : stored.patch.title || 'New item';
  const gone = item !== undefined && !rows.has(id);

  const open = () => {
    const { pathname } = router.state.location;
    if (item) {
      if (!requestEdit(id)) void router.navigate({ to: '/items' });
      return;
    }
    const { parent, start } = stored as NewCopy;
    // Start keeps the form on its own page; from a page that is no list, the list opens.
    const here = pathname.endsWith('/items') || pathname.endsWith('/start');
    void router.navigate({
      to: pathname.endsWith('/start') ? '/start' : '/items',
      search: (prev: ViewSearch): ViewSearch => ({ ...(here && prev), item: undefined, new: true, parent }),
      state: { ...OPENED_HERE, newItem: start } as HistoryState
    });
  };

  return (
    <>
      <PageNotice
        actions={
          <>
            {gone ? <CopyButton text={typed(item)} what="text" label="Copy text" size="default" /> : <Button onClick={open}>Open</Button>}
            <Button onClick={() => setAsking(true)}>Discard</Button>
          </>
        }
      >
        {gone ? `“${title}” no longer exists. Its unsaved text is still here.` : `Unsaved text in ${item ? `“${title}”` : 'a new item'}.`}
      </PageNotice>
      {asking && (
        <DiscardChangesDialog
          open
          creates={!item}
          title={title}
          onKeep={() => setAsking(false)}
          onDiscard={() => removeCopy(id)}
        />
      )}
    </>
  );
}
