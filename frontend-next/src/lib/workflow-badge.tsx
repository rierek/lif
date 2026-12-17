import { colorValue, useWorkflow, type Entry } from '@/lib/workflow';

/** A colour dot and a name; a name the configuration lacks keeps itself in the neutral colour. */
function Badge({ entry, testId }: { entry: Entry; testId: string }) {
  return (
    <span data-testid={testId} data-known={entry.known} data-color={entry.color} className="inline-flex items-center gap-1">
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: colorValue(entry.color) }} />
      {entry.name}
    </span>
  );
}

export const StatusBadge = ({ status }: { status: string }) => <Badge entry={useWorkflow().status(status)} testId="status" />;
export const TypeBadge = ({ type }: { type: string }) => <Badge entry={useWorkflow().type(type)} testId="type" />;
export const PriorityBadge = ({ priority }: { priority: string }) => (
  <Badge entry={useWorkflow().priority(priority)} testId="priority" />
);

/** The status as a colour dot and its glyph (symbol, else short), so the meaning does not hang on colour; the name is the accessible name and the tooltip. `glyph={false}`: the dot alone, for a row that prints the name beside it. */
export function StatusDot({ status, glyph = true }: { status: string; glyph?: boolean }) {
  const entry = useWorkflow().status(status);
  return (
    <span
      // The dot alone sits beside the printed name: assistive technology reads the name once.
      {...(glyph ? { role: 'img', 'aria-label': entry.name } : { 'aria-hidden': true })}
      title={entry.name}
      data-testid="status"
      data-known={entry.known}
      data-color={entry.color}
      className="inline-flex h-5 shrink-0 items-center gap-1"
    >
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: colorValue(entry.color) }} />
      {glyph && (
        <span aria-hidden data-testid="status-glyph" className="min-w-[1ch] text-center text-[0.625rem] leading-none text-text-muted">
          {entry.symbol || entry.short}
        </span>
      )}
    </span>
  );
}
