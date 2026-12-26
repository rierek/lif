import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useWorkflow } from '@/lib/workflow';

type StatusLabelProps = {
  /** The status name of the item; the workflow gives its glyph (shape per status) and colour. */
  status: string;
  /** Recede by colour, for done or context rows. */
  dim?: boolean;
  /** `large`: the glyph at 1.25 rem and the name in the label role, where the status leads a list of properties (the item drawer). */
  size?: 'default' | 'large';
  /** The glyph is not named: the name beside it says it already, so a screen reader hears it once. */
  decorative?: boolean;
  /** Without room for the name: the glyph alone, named by the status; the name shows on hover. */
  glyphOnly?: boolean;
};

/**
 * The status of an item as its glyph and its name in one line. A narrow grid cell hides the name visually
 * (`GridCell width="status"`); the glyph, named by the status, still says it.
 */
export function StatusLabel({ status, dim = false, size = 'default', decorative = false, glyphOnly = false }: StatusLabelProps) {
  const entry = useWorkflow().status(status);
  return (
    <span className="inline-flex items-center gap-2" title={glyphOnly ? entry.name : undefined}>
      <Icon glyph={entry.glyph} tone={entry.color} dim={dim} size={size} label={decorative ? undefined : entry.name} data-testid="status" data-known={entry.known} data-color={entry.color} />
      {!glyphOnly && (
        <Text variant={size === 'large' ? 'label' : 'meta'} tone={dim ? 'dim' : undefined} data-slot="status-name">
          {entry.name}
        </Text>
      )}
    </span>
  );
}
