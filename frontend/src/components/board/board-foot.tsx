import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';

interface BoardFootProps {
  /** What the cell holds, as "completed in “Summer fair”": the name of its button, so many cells do not all say "3 more". */
  cell: string;
  /** How many cards the cell shows. */
  shown: number;
  /** How many it holds. */
  total: number;
  /** A cell of a lane: all its cards show. */
  open?: boolean;
  /** A cell of a lane: "N more" and "Show fewer". Without it the foot is that of a column, which leads to the List. */
  onToggle?: () => void;
  /** "Show all in the list" of a column. */
  onShowAll: () => void;
}

/** The foot of a cell of the Board that is cut: in a lane the rest opens in place, else the List shows all of the column. */
export function BoardFoot({ cell, shown, total, open = false, onToggle, onShowAll }: BoardFootProps) {
  return onToggle ? (
    <Button appearance="link" aria-label={`${open ? 'Show fewer' : `${total - shown} more`}, ${cell}`} aria-expanded={open} onClick={onToggle}>
      {open ? 'Show fewer' : `${total - shown} more`}
    </Button>
  ) : (
    <>
      <Text variant="meta">
        {shown} of {total}, newest first
      </Text>
      <Button appearance="link" onClick={onShowAll}>
        Show all in the list
      </Button>
    </>
  );
}
