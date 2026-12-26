import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useUnsaved } from '@/lib/page-check';
import { cn } from '@/lib/utils';

export interface SavedViewNameBoxProps {
  /** The accessible name of the box; with the buttons beside it, also its visible label. */
  label: string;
  /** The name it starts with, selected (a rename); without one the box is empty. */
  initial?: string;
  /** The words of the button that saves. */
  action?: string;
  /** Where "Save" and "Cancel" stand: beside the box (the title line), under it (the phone sheet), nowhere (the sidebar). */
  buttons?: 'beside' | 'below' | 'none';
  /** Why saving is off now (no connection, read-only): the box keeps its text. */
  off: string | null;
  /** Takes the name, cut at both ends. It resolves to why the name is refused, or to nothing once the view is saved. */
  onSubmit: (name: string) => Promise<string | undefined>;
  /** "Cancel" or Escape. */
  onCancel: () => void;
}

/** The box a view gets its name in: Enter or the button saves, Escape or "Cancel" closes. A refused name stays, with the reason under it. */
export function SavedViewNameBox({ label, initial = '', action = 'Save', buttons = 'beside', off, onSubmit, onCancel }: SavedViewNameBoxProps) {
  const form = useRef<HTMLFormElement>(null);
  const reason = useId();
  const box = useId();
  const labelled = buttons === 'beside';
  const [name, setName] = useState(initial);
  const [problem, setProblem] = useState<string>();
  const [pending, setPending] = useState(false);
  const disabled = pending || off !== null;
  useUnsaved(name.trim() !== '' && name.trim() !== initial);
  const submit = async () => {
    if (disabled) return;
    setPending(true);
    const refused = await onSubmit(name.trim());
    setPending(false);
    setProblem(refused);
    if (refused !== undefined) form.current?.querySelector('input')?.focus();
  };
  return (
    <form
      ref={form}
      className={cn('flex min-w-0 grow flex-wrap items-center gap-2', labelled ? 'justify-start' : 'justify-end')}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // The box only: not the search, not a drawer around the page.
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      {labelled && (
        <Text variant="body" render={<label htmlFor={box} className="max-md:basis-full" />}>
          {label}
        </Text>
      )}
      <span className={cn('min-w-40', labelled ? 'w-60 max-md:w-auto max-md:grow' : 'max-w-80 grow basis-60')}>
        <TextField
          id={box}
          aria-label={labelled ? undefined : label}
          aria-describedby={problem ? reason : undefined}
          value={name}
          onValueChange={(next) => {
            setName(next);
            setProblem(undefined);
          }}
          disabled={pending}
          autoFocus
        />
      </span>
      {buttons !== 'none' && (
        <span className={cn('flex gap-2', labelled && 'max-md:basis-full', buttons === 'below' && 'basis-full justify-end')}>
          <Button appearance="outline" className="py-0" disabled={disabled} onClick={() => void submit()}>
            {action}
          </Button>
          <Button onClick={onCancel}>Cancel</Button>
        </span>
      )}
      {off !== null && <Text variant="meta">{off}</Text>}
      {problem && (
        <span id={reason} role="alert" className="basis-full">
          <Text variant="body" tone="danger">
            {problem}
          </Text>
        </span>
      )}
    </form>
  );
}
