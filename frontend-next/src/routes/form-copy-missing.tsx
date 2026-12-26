import { useRouter } from '@tanstack/react-router';
import { useItemBody } from '@/components/item-detail/use-item-body';
import type { ItemCopy } from '@/lib/form-copy';
import { FormCopyTold } from '@/routes/form-copy-told';

/** The text a person typed, for the clipboard: what an item without a form still holds. */
const typed = ({ patch, text, newParent, mayExist }: ItemCopy) =>
  [patch.title, text?.draft, ...(patch.setExtra ?? []).map((entry) => `${entry.key}: ${entry.value}`), newParent?.title ?? mayExist].filter(Boolean).join('\n\n');

/** An item that is not in the list: the server says whether it is archived or gone. */
export function FormCopyMissing({ id, copy, more }: { id: string; copy: ItemCopy; more: number }) {
  const router = useRouter();
  const [{ data }] = useItemBody(id);
  if (!data) return null;
  const item = data.item;
  const text = typed(copy);
  if (item?.archived) {
    const open = () => void router.navigate({ to: '/archive', search: { item: [id] } });
    return <FormCopyTold id={id} more={more} title={item.title} says={`“${item.title}” is archived. Its unsaved ${text ? 'text is' : 'changes are'} still here.`} open={open} text={text} />;
  }
  return <FormCopyTold id={id} more={more} title={copy.title} says={`“${copy.title}” no longer exists. Its unsaved ${text ? 'text is still here.' : 'changes cannot be restored.'}`} text={text} gone />;
}
