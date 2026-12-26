import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';

/** The server takes at most this many changes in one call (`MaxBatchChanges` in pkg/itemgraph/batch.go), so one Undo brings all back. */
export const MAX_ARCHIVE = 5000;

/** Why `count` cards cannot be archived now: more than one call takes, else `off`. */
export const archiveReason = (count: number, off: string | undefined) =>
  count > MAX_ARCHIVE ? `At most ${MAX_ARCHIVE.toLocaleString('en-US')} items at a time. Narrow the board with a filter.` : off;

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
  /** Writes the reason it is off under the button: a phone has no hover. */
  say?: boolean;
}

/** "Archive all" under the cards of a finished column of the Board on a phone, with the number it takes; on the desk it is an entry of the column menu. It asks nothing: the message offers Undo. */
export function ArchiveAll({ status, count, off, busy, onArchive, say = false }: ArchiveAllProps) {
  const reason = archiveReason(count, off);
  const stopped = busy || !!reason;
  return (
    <>
      {/* Not `disabled`: it keeps its title under the pointer and its place in the tab order. */}
      <Button appearance="outline" size="small" aria-disabled={stopped || undefined} title={reason} aria-label={busy ? undefined : `Archive all ${count} ${status} cards`} onClick={stopped ? undefined : (event) => onArchive(event.currentTarget)}>
        {busy ? 'Archiving…' : `Archive all ${count}`}
      </Button>
      {say && !busy && reason && <Text variant="meta">{reason}</Text>}
    </>
  );
}
