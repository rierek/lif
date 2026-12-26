import { useRouter, type HistoryState } from '@tanstack/react-router';
import { requestEdit } from '@/lib/edit-request';
import { type CloseCopy, closeOf, type ItemCopy, isNew, type NewCopy, readCopy } from '@/lib/form-copy';
import { OPENED_HERE } from '@/lib/history';
import { openForm } from '@/lib/start-new-item';
import { useSnapshot, useStoreLoaded } from '@/lib/use-items';
import type { ViewSearch } from '@/lib/view-url';
import { FormCopyMissing } from '@/routes/form-copy-missing';
import { FormCopyTold } from '@/routes/form-copy-told';

/**
 * The notice of unsaved text whose form or dialog is not open: "Open" brings it back, "Discard" asks first, as the form does. An item
 * that is archived or gone has no form; its text can be copied.
 */
export function FormCopyNotice({ id, more }: { id: string; more: number }) {
  const router = useRouter();
  const loaded = useStoreLoaded();
  const { rows } = useSnapshot();
  const stored = readCopy<ItemCopy | NewCopy | CloseCopy>(id);
  if (!stored || !loaded) return null;

  if (isNew(id)) {
    const { parent, start, patch } = stored as NewCopy;
    const open = () => {
      // An open form of another parent takes it, after its own question.
      if (openForm.take) return openForm.take(start, parent);
      const { pathname } = router.state.location;
      // Start keeps the form on its own page; from a page that is no list, the list opens.
      const here = pathname.endsWith('/items') || pathname.endsWith('/start');
      void router.navigate({
        to: pathname.endsWith('/start') ? '/start' : '/items',
        search: (prev: ViewSearch): ViewSearch => ({ ...(here && prev), item: undefined, new: true, parent }),
        state: { ...OPENED_HERE, newItem: start } as HistoryState
      });
    };
    return <FormCopyTold id={id} more={more} title={patch.title || 'New item'} says={patch.title ? `Unsaved text in the new item “${patch.title}”.` : 'Unsaved text in a new item.'} open={open} />;
  }

  const row = rows.get(closeOf(id)?.item ?? id);
  if (!row) return <FormCopyMissing id={id} copy={stored as ItemCopy | CloseCopy} more={more} />;
  const open = () => {
    if (!requestEdit(id)) void router.navigate({ to: '/items' });
  };
  return <FormCopyTold id={id} more={more} title={row.title} says={`Unsaved text in “${row.title}”.`} open={open} />;
}
