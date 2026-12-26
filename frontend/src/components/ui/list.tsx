import { Children, type ReactNode } from 'react';

// Written out in full: Tailwind finds a class only as a whole string.
// In a row each item is a flex box, so a framed part (a Badge) sets the height of its item, not the line of the text around.
const DIRECTION = { column: { list: 'grid gap-1', item: 'wrap-anywhere' }, row: { list: 'flex flex-wrap gap-1', item: 'flex wrap-anywhere' } } as const;

type ListProps = {
  /** One list item per child (text or a part). */
  children: ReactNode;
  /** `column` (default): one below the other. `row`: side by side, wrapping. */
  direction?: keyof typeof DIRECTION;
  /** The accessible name of the list. */
  label?: string;
};

/** Plain items as a list; a long item breaks anywhere rather than widen its column. */
export function List({ children, direction = 'column', label }: ListProps) {
  return (
    <ul aria-label={label} className={DIRECTION[direction].list}>
      {Children.toArray(children).map((child, index) => (
        <li key={typeof child === 'object' && child !== null && 'key' in child && child.key !== null ? child.key : index} className={DIRECTION[direction].item}>
          {child}
        </li>
      ))}
    </ul>
  );
}
