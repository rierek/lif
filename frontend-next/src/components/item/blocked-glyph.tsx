import { Ban } from 'lucide-react';
import { Icon } from '@/components/ui/icon';
import { useBlocked } from '@/lib/blocked';

type BlockedGlyphProps = {
  /** The item; the glyph follows the server's blocked state of it. */
  id: string;
  /** Recede by colour, for done or context rows. */
  dim?: boolean;
};

/**
 * The blocked state of an item as the `Ban` glyph of the toolbar's Blocked switch in the danger colour, named "Blocked". A free item
 * shows nothing, so the cell stays empty.
 */
export function BlockedGlyph({ id, dim = false }: BlockedGlyphProps) {
  if (!useBlocked(id)) return null;
  return (
    <span className="inline-flex text-status-danger">
      <Icon glyph={Ban} label="Blocked" dim={dim} data-testid="blocked" />
    </span>
  );
}
