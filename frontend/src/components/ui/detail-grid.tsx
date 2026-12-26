import { Children, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

type DetailGridProps = {
  /** The main sections before the side ones in reading order (a title, a state). */
  lead?: ReactNode;
  /** The side sections at the top (properties); in one column they follow `lead`. */
  side?: ReactNode;
  /** The rest of the main sections (relations, description). */
  main?: ReactNode;
  /** The side section at the end (file facts); in one column it comes last. */
  foot?: ReactNode;
  /**
   * For a grid above a sticky foot in a scroll box (`Form`): from a wide container both columns end above that foot. `main` takes the
   * height left under `lead`, and `side`, when longer, scrolls by itself.
   */
  fill?: boolean;
} & { [data: `data-${string}`]: string | undefined };

/** With `fill`: `--fill` is the room from the top of the grid to what follows it in the scroll box, `--fill-main` what `lead` leaves of it. */
function useRoom(fill: boolean) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const grid = box.current!;
    let port = grid.parentElement;
    while (port && !/auto|scroll/.test(getComputedStyle(port).overflowY)) port = port.parentElement;
    if (!fill || !port) return;
    const scroller = port;
    const host = grid.parentElement!;
    const main = grid.querySelector('[data-main]');
    const measure = () => {
      const top = grid.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      const gap = parseFloat(getComputedStyle(host).rowGap) || 0;
      let after = 0;
      for (let next = grid.nextElementSibling; next; next = next.nextElementSibling) after += next.getBoundingClientRect().height + gap;
      const room = scroller.clientHeight - parseFloat(getComputedStyle(scroller).paddingBottom) - top - after;
      grid.style.setProperty('--fill', `${room}px`);
      if (main) grid.style.setProperty('--fill-main', `${room - (main.getBoundingClientRect().top - grid.getBoundingClientRect().top)}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(host);
    return () => observer.disconnect();
  }, [fill]);
  return box;
}

/**
 * Sections in one column in reading order, which is also the DOM and Tab order. From a wide container (`@columns`) the main
 * sections stay in a column of up to 75ch, `side` and `foot` move to a 20rem column beside them by grid placement: `side`
 * spans the main rows plus a flexible last row, `foot` sits below it (or spans them all without `side`).
 */
export function DetailGrid({ lead, side, main, foot, fill = false, ...data }: DetailGridProps) {
  const box = useRoom(fill);
  const first = Children.toArray(lead);
  const rest = Children.toArray(main);
  const count = first.length + rest.length;
  const hasSide = Children.count(side) > 0;
  // Under the main rows: one that takes what a longer side column adds, and one for `foot`. With `fill` and no `foot` two empty rows
  // would only add their gaps below the fold, so the last main row takes it: a longer side column never stretches the rows above.
  const spare = fill && !foot ? 0 : 1;
  const autos = spare ? count : count - 1;
  const layout = {
    '--main': count + spare,
    '--file': hasSide ? count + 2 : 1,
    '--file-span': hasSide ? 1 : count + 1,
    '--rows': `${autos > 0 ? `repeat(${autos}, auto) ` : ''}${spare ? '1fr auto' : '1fr'}`
  } as CSSProperties;
  // Every main section is pinned to column 1, so the main sections stack there whatever the side column holds. The cell is a grid, so a
  // section that is a line of text keeps the height of its own line, not of the line box around it.
  const pin = (child: ReactNode, index: number, filled = false) => (
    <div
      key={typeof child === 'object' && child !== null && 'key' in child && child.key !== null ? child.key : index}
      data-main={filled || undefined}
      className={cn('grid grid-cols-1 @columns:col-start-1', filled && '@columns:h-(--fill-main) @columns:min-h-72 @columns:grid-rows-[minmax(0,1fr)]')}
    >
      {child}
    </div>
  );
  return (
    <div ref={box} className="@container">
      <article
        {...data}
        style={layout}
        className="grid grid-cols-1 gap-5 @columns:grid-cols-[minmax(0,75ch)_20rem] @columns:justify-center @columns:gap-x-8 @columns:[grid-template-rows:var(--rows)]"
      >
        {first.map((child, index) => pin(child, index))}
        {hasSide && (
          // A little room around the scroll box keeps the focus rings of the fields whole.
          <div className={cn('@columns:col-start-2 @columns:row-span-(--main) @columns:row-start-1 @columns:self-start', fill && '@columns:-m-1 @columns:max-h-(--fill) @columns:overflow-y-auto @columns:p-1')}>
            {side}
          </div>
        )}
        {rest.map((child, index) => pin(child, index, fill && index === 0))}
        {foot && <div className="@columns:col-start-2 @columns:row-span-(--file-span) @columns:row-start-(--file) @columns:self-start">{foot}</div>}
      </article>
    </div>
  );
}
