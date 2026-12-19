import type { ReactNode } from 'react';

type GroupLabelProps = {
  /** The name of the group, a Badge (a status). */
  children: ReactNode;
  /** How many rows the group holds. */
  count: number;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/** The head of a group of rows, in bold: its name, then its count in a muted colour. */
export function GroupLabel({ children, count, ...data }: GroupLabelProps) {
  return (
    <span {...data} className="font-semibold">
      {children} <span className="text-text-muted">{count}</span>
    </span>
  );
}
