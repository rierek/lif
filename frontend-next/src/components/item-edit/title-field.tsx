import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { disabledText } from '@/components/item-edit/write-notice';
import { useItemWrite } from '@/lib/use-item-write';

const FACE = 'rounded-sm text-left hover:underline hover:decoration-dotted hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus-ring';

/**
 * The title of an item as a button: it turns into a text field with its text selected. Typing is the pending change (`edit`); Enter or
 * leaving the field saves the trimmed title when it differs from the stored one; Escape drops the pending change and gives the focus
 * back to the button. `fallback` shows while the item is not in the live store.
 */
export function TitleField({ id, fallback }: { id: string; fallback: string }) {
  const write = useItemWrite(id);
  const [editing, setEditing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const back = useRef(false);
  const live = write.shown !== undefined;
  const open = editing && live;
  useEffect(() => {
    if (open) input.current?.select();
    else if (back.current) {
      back.current = false;
      button.current?.focus();
    }
  }, [open]);
  if (!write.shown || !write.row) return <>{fallback}</>;

  const title = write.shown.title;
  const finish = (save: boolean, refocus: boolean) => {
    if (!open) return;
    setEditing(false);
    back.current = refocus;
    // Over a foreign change the typed title stays pending: the banner decides, and a save here would take the banner away under the pointer.
    if (save && write.view.state === 'conflict') return;
    const next = title.trim();
    if (save && next !== '' && next !== write.row?.title) void write.write({ title: next });
    else write.reload();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      finish(true, true);
    } else if (event.key === 'Escape') {
      // The drawer reads a handled Escape as none of its own and stays open.
      event.preventDefault();
      finish(false, true);
    }
  };

  if (open) {
    return (
      <input
        ref={input}
        type="text"
        aria-label="Title"
        value={title}
        onChange={(event) => write.edit({ title: event.target.value })}
        onKeyDown={onKeyDown}
        onBlur={() => finish(true, false)}
        className="w-full min-w-0 rounded-sm border border-border bg-inset px-1 text-inherit focus-visible:outline-2 focus-visible:outline-focus-ring"
      />
    );
  }
  const reason = disabledText(write.disabledReason);
  return reason === null ? (
    <button ref={button} type="button" aria-label="Edit title" onClick={() => setEditing(true)} className={FACE}>
      {title}
    </button>
  ) : (
    <button ref={button} type="button" aria-label="Edit title" aria-disabled="true" title={reason} className={FACE}>
      {title}
    </button>
  );
}
