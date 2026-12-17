import { colorValue, useWorkflow } from '@/lib/workflow';

/** A status as a colour dot and its name; a status the configuration lacks keeps its name in the neutral colour. */
export function StatusBadge({ status }: { status: string }) {
  const entry = useWorkflow().status(status);
  return (
    <span data-testid="status" data-known={entry.known} data-color={entry.color} className="inline-flex items-center gap-1">
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: colorValue(entry.color) }} />
      {entry.name}
    </span>
  );
}
