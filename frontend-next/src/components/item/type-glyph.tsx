import { Icon } from '@/components/ui/icon';
import { useWorkflow } from '@/lib/workflow';

type TypeGlyphProps = {
  /** The type name of the item; the workflow gives its glyph and colour. */
  type: string;
  /** Recede by colour, for done or context rows. */
  dim?: boolean;
};

/** The type of an item as its coloured glyph, named by the type (tooltip and accessible name). */
export function TypeGlyph({ type, dim = false }: TypeGlyphProps) {
  const entry = useWorkflow().type(type);
  return <Icon glyph={entry.glyph} tone={entry.color} dim={dim} label={entry.name} data-testid="type" data-known={entry.known} />;
}
