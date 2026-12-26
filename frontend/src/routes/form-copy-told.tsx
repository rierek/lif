import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { DiscardChangesDialog } from '@/components/ui/discard-changes-dialog';
import { PageNotice } from '@/components/ui/page-notice';
import { NOTICES_ID } from '@/components/ui/toast-region';
import { isNew, removeCopy } from '@/lib/form-copy';
import { focusMain } from '@/lib/use-return-focus';

export type ToldProps = {
  id: string;
  /** How many other copies wait behind this one. */
  more: number;
  title: string;
  /** What the notice says. */
  says: string;
  /** Without a way to a form there is none. */
  open?: () => void;
  text?: string;
  gone?: boolean;
};

/** One notice of unsaved text: what it says, "Open" and "Copy text" where there are such, and "Discard", which asks first. */
export function FormCopyTold({ id, more, title, says, open, text, gone = false }: ToldProps) {
  const [asking, setAsking] = useState(false);
  const discard = () => {
    removeCopy(id);
    // The notice and its button are gone: the next one takes the focus, else the page.
    requestAnimationFrame(() => {
      const next = document.querySelector<HTMLElement>(`#${NOTICES_ID} button`);
      if (next) next.focus();
      else focusMain();
    });
  };
  return (
    <>
      <PageNotice
        // Under the question it would cover a part of a phone screen.
        yields={asking}
        actions={
          <>
            {open && <Button onClick={open}>Open</Button>}
            {text && <CopyButton text={text} what="text" label="Copy text" size="default" />}
            <Button onClick={() => setAsking(true)}>Discard</Button>
          </>
        }
      >
        {more > 0 ? `${says} ${more} more after this one.` : says}
      </PageNotice>
      {asking && <DiscardChangesDialog open stored={gone && !text ? 'changes' : 'text'} gone={gone} creates={isNew(id)} title={title} onKeep={() => setAsking(false)} onDiscard={discard} />}
    </>
  );
}
