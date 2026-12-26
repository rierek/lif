import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useRef } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Button } from './button';
import { Text } from './text';

type DiscardChangesDialogProps = {
  /** The dialog is open: a form with changes was asked to close. */
  open: boolean;
  /** The name of what the form edits: the question says whose changes are lost. */
  title: string;
  /** The question is about a save without an answer: "Stay" (`onKeep`) or "Leave" (`onDiscard`). */
  unanswered?: boolean;
  /** The form is of a new item: what is lost is that it gets created. */
  creates?: boolean;
  /** No form is open: what was typed is kept in the background, and the button that keeps it names it. */
  stored?: 'text' | 'changes';
  /** What the text belongs to is gone: the question says so. */
  gone?: boolean;
  /** Keep editing, Escape or the Close button: the form stays with its changes. */
  onKeep: () => void;
  /** Discard: the changes go and the form closes. */
  onDiscard: () => void;
};

/** Asks once before a form closes and something could be lost: keeping (the focus starts here) or going (danger). */
export function DiscardChangesDialog({ open, title, unanswered = false, creates = false, stored, gone = false, onKeep, onDiscard }: DiscardChangesDialogProps) {
  const keep = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onKeep()}
      size="sm"
      title={unanswered ? 'Leave without the answer?' : 'Discard changes?'}
      initialFocus={keep}
      footer={
        <>
          <Button ref={keep} onClick={onKeep}>
            {unanswered ? 'Stay' : stored ? `Keep ${stored}` : 'Keep editing'}
          </Button>
          <Button appearance="danger" onClick={onDiscard}>
            {unanswered ? 'Leave' : 'Discard'}
          </Button>
        </>
      }
    >
      {/* In the body, not under the title: a body without content reads as a broken dialog. */}
      <Text variant="body" render={<DialogPrimitive.Description className="wrap-anywhere" />}>
        {unanswered ? 'The change may still be saved.' : creates ? `“${title}” is not created yet.` : gone ? `“${title}” no longer exists. Its unsaved changes go for good.` : `Your changes to “${title}” are not saved.`}
      </Text>
    </Dialog>
  );
}
