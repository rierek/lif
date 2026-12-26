import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { priorityGlyph } from '@/lib/glyphs';
import { textTone, toneProps } from '@/lib/tone';
import { useWorkflow } from '@/lib/workflow';

type PriorityLabelProps = {
  /** The priority name of the item; the workflow gives its symbol and colour. */
  priority: string;
  /** Recede by colour, for done or context rows. */
  dim?: boolean;
  /** Stand out: the name too takes the priority colour (AA text) in the label role, so a high or critical item catches the eye and a grey one stays quiet (the item drawer header). */
  salient?: boolean;
  /** With `salient`: on a phone the symbol stands for the name, where the priority has one (the drawer head, beside its buttons). */
  compact?: boolean;
  /** Only the symbol, for a legend that names the priority beside it. */
  symbolOnly?: boolean;
};

/**
 * The priority of an item as its symbol (‼ and ! from the configuration; the arrows ↓ and → as arrow icons) in the priority's colour and its name,
 * no fill. The name keeps the text colour, so it passes AA on any surface; the symbol only supports it. A priority without a symbol
 * shows its name, aligned with the others.
 */
export function PriorityLabel({ priority, dim = false, salient = false, compact = false, symbolOnly = false }: PriorityLabelProps) {
  const entry = useWorkflow().priority(priority);
  const colour = toneProps(entry.color, dim);
  const glyph = priorityGlyph(entry.symbol);
  return (
    <span className="inline-flex items-center gap-1.5" data-known={entry.known} data-color={entry.color}>
      {/* The symbol column keeps its width without a symbol, so the names line up. */}
      <span aria-hidden className={`flex w-3.5 justify-center font-semibold ${colour.className}`} style={colour.style}>
        {glyph ? <Icon glyph={glyph} size="small" tone={entry.color} dim={dim} /> : entry.symbol || '\u00a0'}
      </span>
      {symbolOnly ? null : salient ? (
        <span className={compact && entry.symbol ? 'max-sm:sr-only' : undefined}>
          <Text variant="label" style={textTone(entry.color)} data-testid="priority">
            {entry.name}
          </Text>
        </span>
      ) : (
        <Text variant="meta" tone={dim ? 'dim' : undefined} data-testid="priority">
          {entry.name}
        </Text>
      )}
    </span>
  );
}
