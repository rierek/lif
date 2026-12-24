import { Children, type CSSProperties, type ReactNode } from 'react';

type DetailGridProps = {
  /** The main sections before the side ones in reading order (a title, a state). */
  lead?: ReactNode;
  /** The side sections at the top (properties); in one column they follow `lead`. */
  side?: ReactNode;
  /** The rest of the main sections (relations, description). */
  main?: ReactNode;
  /** The side section at the end (file facts); in one column it comes last. */
  foot?: ReactNode;
} & { [data: `data-${string}`]: string | undefined };

/**
 * Sections in one column in reading order, which is also the DOM and Tab order. From a wide container (`@3xl`) the main
 * sections stay in a column of up to 75ch, `side` and `foot` move to a 20rem column beside them by grid placement: `side`
 * spans the main rows plus a flexible last row, `foot` sits below it (or spans them all without `side`).
 */
export function DetailGrid({ lead, side, main, foot, ...data }: DetailGridProps) {
  const first = Children.toArray(lead);
  const rest = Children.toArray(main);
  const count = first.length + rest.length;
  const hasSide = Children.count(side) > 0;
  const layout = {
    '--main': count + 1,
    '--file': hasSide ? count + 2 : 1,
    '--file-span': hasSide ? 1 : count + 1,
    '--rows': `${count > 0 ? `repeat(${count}, auto) ` : ''}1fr auto`
  } as CSSProperties;
  // Every main section is pinned to column 1, so the main sections stack there whatever the side column holds. The cell is a grid, so a
  // section that is a line of text keeps the height of its own line, not of the line box around it.
  const pin = (child: ReactNode, index: number) => (
    <div key={typeof child === 'object' && child !== null && 'key' in child && child.key !== null ? child.key : index} className="grid @3xl:col-start-1">
      {child}
    </div>
  );
  return (
    <div className="@container">
      <article
        {...data}
        style={layout}
        className="grid grid-cols-1 gap-5 @3xl:grid-cols-[minmax(0,75ch)_20rem] @3xl:justify-center @3xl:gap-x-8 @3xl:[grid-template-rows:var(--rows)]"
      >
        {first.map(pin)}
        {hasSide && <div className="@3xl:col-start-2 @3xl:row-span-(--main) @3xl:row-start-1 @3xl:self-start">{side}</div>}
        {rest.map(pin)}
        {foot && <div className="@3xl:col-start-2 @3xl:row-span-(--file-span) @3xl:row-start-(--file) @3xl:self-start">{foot}</div>}
      </article>
    </div>
  );
}
