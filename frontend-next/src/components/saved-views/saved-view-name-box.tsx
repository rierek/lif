import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';

export interface SavedViewNameBoxProps {
  /** The accessible name of the box. */
  label: string;
  /** Why saving is off now (no connection, read-only): the box keeps its text. */
  off: string | null;
  /** Takes the name, cut at both ends. It resolves to why the name is refused, or to nothing once the view is saved. */
  onSubmit: (name: string) => Promise<string | undefined>;
  /** "Cancel" or Escape. */
  onCancel: () => void;
}

/** The box a view gets its name in: Enter or "Save" saves, Escape or "Cancel" closes. A refused name stays, with the reason under it. */
export function SavedViewNameBox({ label, off, onSubmit, onCancel }: SavedViewNameBoxProps) {
  const form = useRef<HTMLFormElement>(null);
  const reason = useId();
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string>();
  const [pending, setPending] = useState(false);
  const disabled = pending || off !== null;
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
      className="flex min-w-0 grow flex-wrap items-center justify-end gap-2"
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
      <span className="min-w-40 max-w-80 grow basis-60">
        <TextField
          aria-label={label}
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
      <Button appearance="outline" className="py-0" disabled={disabled} onClick={() => void submit()}>
        Save
      </Button>
      <Button onClick={onCancel}>Cancel</Button>
      {off !== null && <Text variant="meta">{off}</Text>}
      {problem && (
        <span id={reason} role="alert" className="basis-full text-right">
          <Text variant="body" tone="danger">
            {problem}
          </Text>
        </span>
      )}
    </form>
  );
}
