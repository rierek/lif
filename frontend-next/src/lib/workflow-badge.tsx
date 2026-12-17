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
