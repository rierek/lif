import { Button } from '@/components/ui/button';

/** The server takes at most this many changes in one call (`MaxBatchChanges` in pkg/itemgraph/batch.go), so one Undo brings all back. */
export const MAX_ARCHIVE = 5000;

export interface ArchiveAllProps {
  /** The status of the column. */
  status: string;
  /** How many cards the column holds. */
  count: number;
  /** Why none can be archived now. */
  off?: string;
  /** The cards are on their way into the archive. */
  busy: boolean;
  /** Archives them; `opener` is the button. */
  onArchive: (opener: HTMLElement) => void;
}

/** "Archive all" of a finished column of the Board, with the number it takes. It asks nothing: the message offers Undo. */
export function ArchiveAll({ status, count, off, busy, onArchive }: ArchiveAllProps) {
  const reason = count > MAX_ARCHIVE ? `At most ${MAX_ARCHIVE.toLocaleString('en-US')} items at a time. Narrow the board with a filter.` : off;
  return (
    <Button appearance="outline" size="small" disabled={busy || !!reason} title={reason} aria-label={busy ? undefined : `Archive all ${count} ${status} cards`} onClick={(event) => onArchive(event.currentTarget)}>
      {busy ? 'Archiving…' : `Archive all ${count}`}
    </Button>
  );
}
