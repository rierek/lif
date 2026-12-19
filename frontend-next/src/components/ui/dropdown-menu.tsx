import { Menu } from '@base-ui/react/menu';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import type { Glyph } from '@/lib/glyphs';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Text } from './text';

// After the shadcn base-nova dropdown-menu (Base UI Menu), cut to five parts and moved to the lif tokens: the popover
// surface, the border, the inset wash of a highlighted item, `--radius` through `rounded-*`.

/** The menu: holds its trigger and content; it opens on click, Enter, Space or the down arrow. */
type DropdownMenuProps = Omit<ComponentProps<typeof Menu.Root>, 'children'> & {
  /** The trigger (`DropdownMenuTrigger`) and the content (`DropdownMenuContent`) with its items. */
  children?: ReactNode;
};

function DropdownMenu(props: DropdownMenuProps) {
  return <Menu.Root {...props} />;
}

/** The trigger: pass the Button that opens the menu as `render` (`render={<Button icon={EllipsisVertical} label="Actions" />}`). */
function DropdownMenuTrigger({ render }: { render: ReactElement }) {
  return <Menu.Trigger data-slot="dropdown-menu-trigger" render={render} />;
}

/** The popup of the items, on the popover surface; it aligns to the end of the trigger by default. */
function DropdownMenuContent({ children, align = 'end' }: { children: ReactNode; align?: 'start' | 'center' | 'end' }) {
  return (
    <Menu.Portal>
      <Menu.Positioner align={align} sideOffset={4} className="z-50 outline-none">
        <Menu.Popup
          data-slot="dropdown-menu-content"
          className="max-h-(--available-height) min-w-40 overflow-y-auto rounded-md border border-border bg-popover p-1 text-text shadow-md outline-none"
        >
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

/** One action: a glyph and its label in one row. `danger` sets both in the danger colour. */
function DropdownMenuItem({
  glyph,
  children,
  appearance,
  onClick
}: {
  glyph?: Glyph;
  children: string;
  appearance?: 'danger';
  onClick: () => void;
}) {
  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      data-appearance={appearance}
      onClick={onClick}
      className={cn(
        'flex min-h-(--control-height) cursor-default items-center gap-2 rounded-sm px-2 outline-none select-none data-disabled:opacity-60 data-highlighted:bg-inset',
        appearance === 'danger' && 'text-status-danger'
      )}
    >
      {glyph && <Icon glyph={glyph} />}
      <Text variant="label" tone={appearance}>
        {children}
      </Text>
    </Menu.Item>
  );
}

/** A line between groups of items (catalogue: divider). */
function DropdownMenuSeparator() {
  return <Menu.Separator data-slot="dropdown-menu-separator" className="-mx-1 my-1 h-px bg-border" />;
}

export { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger };
