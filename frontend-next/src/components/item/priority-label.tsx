import { Text } from '@/components/ui/text';
import { textTone, toneProps } from '@/lib/tone';
import { useWorkflow } from '@/lib/workflow';

type PriorityLabelProps = {
  /** The priority name of the item; the workflow gives its symbol and colour. */
  priority: string;
  /** Recede by colour, for done or context rows. */
  dim?: boolean;
  /** Stand out: the name too takes the priority colour (AA text) in the label role, so a high or critical item catches the eye and a grey one stays quiet (the item drawer header). */
  salient?: boolean;
};

/**
 * The priority of an item as its configured symbol (‼, !, ↓) in the priority's colour and its name, no fill. The name keeps
 * the text colour, so it passes AA on any surface; the symbol only supports it. A priority without a symbol shows its name, aligned with the others.
 */
export function PriorityLabel({ priority, dim = false, salient = false }: PriorityLabelProps) {
  const entry = useWorkflow().priority(priority);
  const colour = toneProps(entry.color, dim);
  return (
    <span className="inline-flex items-center gap-1.5" data-known={entry.known} data-color={entry.color}>
      {/* The symbol column keeps its width without a symbol, so the names line up. */}
      <span aria-hidden className={`w-3 text-center font-semibold ${colour.className}`} style={colour.style}>
        {entry.symbol || '\u00a0'}
      </span>
      {salient ? (
        <Text variant="label" style={textTone(entry.color)} data-testid="priority">
          {entry.name}
        </Text>
      ) : (
        <Text variant="meta" tone={dim ? 'dim' : undefined} data-testid="priority">
          {entry.name}
        </Text>
      )}
    </span>
  );
}
