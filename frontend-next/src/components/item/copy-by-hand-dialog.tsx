import { useRef } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';

type CopyByHandDialogProps = {
  /** The dialog is open: the browser refused the clipboard. */
  open: boolean;
  /** The text that was to be copied. */
  text: string;
  /** What it is, as the message would name it: "the front matter of “Alpha”". */
  what: string;
  /** Escape or the Close button. */
  onClose: () => void;
};

/** The text of a Copy the browser refused, selected, ready to copy by hand. */
export function CopyByHandDialog({ open, text, what, onClose }: CopyByHandDialogProps) {
  const body = useRef<HTMLDivElement>(null);
  /** The focus goes into the box with all of it selected, read from its first line. */
  const selected = () => {
    const box = body.current?.querySelector('textarea');
    box?.select();
    if (box) box.scrollTop = 0;
    return box;
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title="Copy by hand"
      initialFocus={selected}
    >
      <Stack ref={body} gap={3}>
        <Text variant="body">The browser did not let the page write the clipboard. Copy the selected text by hand: {what}.</Text>
        <TextField rows={12} value={text} onValueChange={() => {}} aria-label="Text to copy" />
      </Stack>
    </Dialog>
  );
}
