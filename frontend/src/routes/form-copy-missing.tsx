import { useRouter } from '@tanstack/react-router';
import { useItemBody } from '@/components/item-detail/use-item-body';
import { type CloseCopy, closeOf, type ItemCopy } from '@/lib/form-copy';
import { FormCopyTold } from '@/routes/form-copy-told';

/** The text a person typed, for the clipboard: what an item without a form still holds. */
const typed = (copy: ItemCopy | CloseCopy) => {
  if (!('patch' in copy)) return [copy.summary, copy.commit, copy.reason].filter(Boolean).join('\n\n');
  const { patch, text, newParent, mayExist } = copy;
  return [patch.title, text?.draft, ...(patch.setExtra ?? []).map((entry) => `${entry.key}: ${entry.value}`), newParent?.title ?? mayExist].filter(Boolean).join('\n\n');
};

/** An item that is not in the list: the server says whether it is archived or gone. */
export function FormCopyMissing({ id, copy, more }: { id: string; copy: ItemCopy | CloseCopy; more: number }) {
  const router = useRouter();
  const itemId = closeOf(id)?.item ?? id;
  const [{ data }] = useItemBody(itemId);
  if (!data) return null;
  const item = data.item;
  const text = typed(copy);
  if (item?.archived) {
    const open = () => void router.navigate({ to: '/archive', search: { item: [itemId] } });
    return <FormCopyTold id={id} more={more} title={item.title} says={`“${item.title}” is archived. Its unsaved ${text ? 'text is' : 'changes are'} still here.`} open={open} text={text} />;
  }
  return <FormCopyTold id={id} more={more} title={copy.title} says={`“${copy.title}” no longer exists. Its unsaved ${text ? 'text is still here.' : 'changes cannot be restored.'}`} text={text} gone />;
}
