import type { ReactNode } from 'react';
import { Text } from './text';

type GroupLabelProps = {
  /** The name of the group: text, a Badge or a StatusLabel. */
  children: ReactNode;
  /** How many rows the group holds. */
  count: number;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/** The head of a group of rows: its name, then its count in a muted colour, centred on one line whatever the name holds (a glyph too). */
export function GroupLabel({ children, count, ...data }: GroupLabelProps) {
  return (
    <span {...data} className="inline-flex items-center gap-1">
      {/* The name is a flex box too: a glyph in it (StatusLabel) then sits on the centre line, not on the text baseline. */}
      <Text variant="label" render={<span className="inline-flex items-center" />}>
        {children}
      </Text>{' '}
      <Text variant="description">{count}</Text>
    </span>
  );
}
