import { useRef } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Button } from './button';

type DiscardChangesDialogProps = {
  /** The dialog is open: a form with changes was asked to close. */
  open: boolean;
  /** Keep editing, Escape or the Close button: the form stays with its changes. */
  onKeep: () => void;
  /** Discard: the changes go and the form closes. */
  onDiscard: () => void;
};

/** Asks once before a form with changes closes: "Keep editing" (the focus starts here) or "Discard" (danger). */
export function DiscardChangesDialog({ open, onKeep, onDiscard }: DiscardChangesDialogProps) {
  const keep = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onKeep()}
      size="sm"
      title="Discard changes?"
      description="Your changes are not saved."
      initialFocus={keep}
      footer={
        <>
          <Button ref={keep} onClick={onKeep}>
            Keep editing
          </Button>
          <Button appearance="danger" onClick={onDiscard}>
            Discard
          </Button>
        </>
      }
    />
  );
}
