import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './button';
import { Text } from './text';

type GroupLabelProps = {
  /** The name of the group: text, a Badge or a StatusLabel. */
  children: ReactNode;
  /** How many rows the group holds. It stays visible while the group is folded. */
  count: number;
  /** The group folds: it is open (`true`) or folded (`false`). The label is then a button with `aria-expanded`. Without it the label is plain text. */
  expanded?: boolean;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/**
 * The head of a group of rows: its name, then its count in a muted colour, centred on one line whatever the name holds (a glyph too).
 * With `expanded` it is the fold button of the group: a chevron, the name and the count in one button named by its content. The button
 * is no tab stop and has no handler of its own: the row that holds it takes the keys, and a click on the button reaches that row, which folds the group.
 */
export function GroupLabel({ children, count, expanded, ...data }: GroupLabelProps) {
  const label = (
    <>
      {/* The name is a flex box too: a glyph in it (StatusLabel) then sits on the centre line, not on the text baseline. */}
      <Text variant="label" render={<span className="inline-flex items-center" />}>
        {children}
      </Text>{' '}
      <Text variant="description">{count}</Text>
    </>
  );
  return (
    <span {...data} className="inline-flex items-center gap-1">
      {expanded === undefined ? (
        label
      ) : (
        <Button
          icon={ChevronRight}
          size="small"
          aria-expanded={expanded}
          tabIndex={-1}
          // Only the chevron (the button's own icon) turns, not a glyph in the name. No ground of its own: the row highlights.
          className="-my-1 -ml-2 gap-1 hover:bg-transparent hover:text-text-muted aria-expanded:[&>svg]:rotate-90"
        >
          {label}
        </Button>
      )}
    </span>
  );
}
