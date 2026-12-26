import type { ReactNode } from 'react';

/**
 * A state the screen shows elsewhere, said without being seen (the number of checked rows, the new place of a moved entry). It stands
 * empty from the start, so what it then holds is announced.
 */
export function Announce({
  children
}: {
  /** What to say now; nothing while there is nothing to say. */
  children?: ReactNode;
}) {
  return (
    <span role="status" className="sr-only">
      {children}
    </span>
  );
}
