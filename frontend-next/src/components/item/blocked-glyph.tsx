import { Ban } from 'lucide-react';
import { Icon } from '@/components/ui/icon';
import { useBlockedLabel } from '@/lib/blocked';
import { useWorkflow } from '@/lib/workflow';

type BlockedGlyphProps = {
  /** The item; the glyph follows the server's blocked state of it. */
  id: string;
  /** Recede by colour, for done or context rows. */
  dim?: boolean;
};

/** What the blocked state of an item waits for, after the server's blocked state; empty for a free item. */
export function useBlockedMark(id: string): string {
  const workflow = useWorkflow();
  return useBlockedLabel(id, (status) => workflow.status(status).archive);
}

/** The `Ban` glyph of a blocked item, named and tooltipped by `label`; nothing without one. For a row that shows it in two places. */
export function BlockedMark({ label, dim = false }: { label: string; dim?: boolean }) {
  if (!label) return null;
  return (
    <span className="inline-flex text-status-danger" title={label}>
      <Icon glyph={Ban} label={label} dim={dim} data-testid="blocked" />
    </span>
  );
}

/**
 * The blocked state of an item as the `Ban` glyph of the toolbar's Blocked switch in the danger colour. Its name and tooltip say
 * what it waits for. A free item shows nothing, so the cell stays empty.
 */
export function BlockedGlyph({ id, dim = false }: BlockedGlyphProps) {
  return <BlockedMark label={useBlockedMark(id)} dim={dim} />;
}
