import { Icon } from '@/components/ui/icon';
import { useColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { useWorkflow } from '@/lib/workflow';

type TypeGlyphProps = {
  /** The type name of the item; the workflow gives its glyph and colour. */
  type: string;
  /** Recede by colour, for done or context rows. */
  dim?: boolean;
  /** The glyph is not named: it stands in a control whose name says what it shows, so a screen reader hears it once. */
  decorative?: boolean;
};

/** The type of an item as its glyph, named by the type (tooltip and accessible name). The colour of the type shows unless the person turned "Coloured type icons" off in the app settings; then the glyph takes the text colour. */
export function TypeGlyph({ type, dim = false, decorative = false }: TypeGlyphProps) {
  const entry = useWorkflow().type(type);
  const coloured = useColouredTypeIcons();
  return <Icon glyph={entry.glyph} tone={coloured ? entry.color : undefined} dim={dim} label={decorative ? undefined : entry.name} data-testid="type" data-known={entry.known} />;
}
