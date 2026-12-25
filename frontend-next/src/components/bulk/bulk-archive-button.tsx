import { FieldTrigger } from '@/components/ui/popover';

type BulkArchiveButtonProps = {
  /** How many of the checked items the button moves: the finished ones into the archive, every one out of it. */
  count: number;
  /** How many items are checked. */
  total: number;
  /** The way back, out of the archive; else into it. */
  unarchive?: boolean;
  /** Why nothing can be written now. */
  disabled?: string | null;
  /** Moves them, without a question: the bar offers Undo. */
  onPick: () => void;
};

/**
 * "Archive" or "Unarchive" of the checked items in the bulk bar, a plain button among the menus. "Archive" says how many it takes when
 * only some checked items are finished, and is off when none is.
 */
export function BulkArchiveButton({ count, total, unarchive = false, disabled = null, onPick }: BulkArchiveButtonProps) {
  const off = disabled ?? (count === 0 && !unarchive ? 'Only finished items can be archived.' : null);
  return (
    <FieldTrigger arrow={false} title={off ?? undefined} aria-disabled={off !== null || undefined} onClick={off === null ? onPick : undefined}>
      {unarchive ? 'Unarchive' : count > 0 && count < total ? `Archive ${count} of ${total}` : 'Archive'}
    </FieldTrigger>
  );
}
