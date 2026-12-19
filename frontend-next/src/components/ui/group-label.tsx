import type { ReactNode } from 'react';
import { Text } from './text';

type GroupLabelProps = {
  /** The name of the group, a Badge (a status). */
  children: ReactNode;
  /** How many rows the group holds. */
  count: number;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/** The head of a group of rows: its name, then its count in a muted colour. */
export function GroupLabel({ children, count, ...data }: GroupLabelProps) {
  return (
    <Text variant="label" {...data}>
      {children} <Text variant="description">{count}</Text>
    </Text>
  );
}
