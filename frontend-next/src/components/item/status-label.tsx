import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useWorkflow } from '@/lib/workflow';

type StatusLabelProps = {
  /** The status name of the item; the workflow gives its glyph (shape per status) and colour. */
  status: string;
  /** Recede by colour, for done or context rows. */
  dim?: boolean;
};

/**
 * The status of an item as its glyph and its name in one line. A narrow grid cell hides the name visually
 * (`GridCell width="status"`); the glyph, named by the status, still says it.
 */
export function StatusLabel({ status, dim = false }: StatusLabelProps) {
  const entry = useWorkflow().status(status);
  return (
    <span className="inline-flex items-center gap-2">
      <Icon glyph={entry.glyph} tone={entry.color} dim={dim} label={entry.name} data-testid="status" data-known={entry.known} data-color={entry.color} />
      <Text variant="meta" tone={dim ? 'dim' : undefined} data-slot="status-name">
        {entry.name}
      </Text>
    </span>
  );
}
