import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type NavigationColumnProps = {
  /** Glyphs only (56 px) or glyphs with names (224 px). The brand, the rows and the foot keep their x and y. */
  collapsed: boolean;
  /** The brand mark, centred over the icon column in a row of its own. */
  brand: ReactNode;
  /** The rows under the brand: each one aligns its glyph with the icon column. A row that may grow long scrolls itself (`min-h-0`). */
  children: ReactNode;
  /** The row at the foot of the column. */
  foot: ReactNode;
} & { [data: `data-${string}`]: string | undefined };

/**
 * The column of the Sidebar: one padding and one icon column in both states; only the width changes, in a short transition
 * that `lif-theme.css` switches off under reduced motion.
 */
export function NavigationColumn({ collapsed, brand, children, foot, ...data }: NavigationColumnProps) {
  return (
    <div
      {...data}
      data-collapsed={collapsed}
      className={cn(
        'flex flex-col justify-between gap-4 overflow-hidden px-1.5 py-3 transition-[width] duration-(--motion-open) ease-(--ease-out-expo)',
        collapsed ? 'w-14' : 'w-56'
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-1">
        <div className="flex h-11 w-11 items-center justify-center">{brand}</div>
        {children}
      </div>
      {foot}
    </div>
  );
}
