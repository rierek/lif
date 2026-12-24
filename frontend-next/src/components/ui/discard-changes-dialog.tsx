import { useRef } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Button } from './button';

type DiscardChangesDialogProps = {
  /** The dialog is open: a form with changes was asked to close. */
  open: boolean;
  /** The question is about a save without an answer: "Stay" (`onKeep`) or "Leave" (`onDiscard`). */
  unanswered?: boolean;
  /** Keep editing, Escape or the Close button: the form stays with its changes. */
  onKeep: () => void;
  /** Discard: the changes go and the form closes. */
  onDiscard: () => void;
};

/** Asks once before a form closes and something could be lost: keeping (the focus starts here) or going (danger). */
export function DiscardChangesDialog({ open, unanswered = false, onKeep, onDiscard }: DiscardChangesDialogProps) {
  const keep = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onKeep()}
      size="sm"
      title={unanswered ? 'Leave without the answer?' : 'Discard changes?'}
      description={unanswered ? 'The change may still be saved.' : 'Your changes are not saved.'}
      initialFocus={keep}
      footer={
        <>
          <Button ref={keep} onClick={onKeep}>
            {unanswered ? 'Stay' : 'Keep editing'}
          </Button>
          <Button appearance="danger" onClick={onDiscard}>
            {unanswered ? 'Leave' : 'Discard'}
          </Button>
        </>
      }
    />
  );
}
