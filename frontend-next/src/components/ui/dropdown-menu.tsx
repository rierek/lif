import { Menu } from '@base-ui/react/menu';
import { Check } from 'lucide-react';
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

/**
 * A setting that is on or off: the label and a check at the end. A click flips it and the menu stays open, so several settings
 * can be set in one go.
 */
function DropdownMenuCheckboxItem({
  children,
  checked,
  onCheckedChange,
  disabled
}: {
  children: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** The setting cannot change now (the last shown column stays); the label recedes by colour. */
  disabled?: boolean;
}) {
  return (
    <Menu.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      checked={checked}
      onCheckedChange={(next) => onCheckedChange(next)}
      disabled={disabled}
      closeOnClick={false}
      className="flex min-h-(--control-height) cursor-default items-center justify-between gap-6 rounded-sm px-2 outline-none select-none data-highlighted:bg-inset"
    >
      <Text variant="label" tone={disabled ? 'dim' : undefined}>
        {children}
      </Text>
      <Menu.CheckboxItemIndicator className="flex data-unchecked:invisible" keepMounted>
        <Icon glyph={Check} />
      </Menu.CheckboxItemIndicator>
    </Menu.CheckboxItem>
  );
}

/** The name of a group in the menu: a small muted line above its items. */
function GroupName({ children }: { children: string }) {
  return (
    <Menu.GroupLabel className="px-2 pt-1 pb-0.5">
      <Text variant="meta">{children}</Text>
    </Menu.GroupLabel>
  );
}

/** A named group of items (checkbox items, say): a `group` named by `label`. Split groups with a `DropdownMenuSeparator`. */
function DropdownMenuGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Menu.Group data-slot="dropdown-menu-group">
      <GroupName>{label}</GroupName>
      {children}
    </Menu.Group>
  );
}

/** One choice of several (a setting with named values): a group named by `label`, its items `DropdownMenuRadioItem`. */
function DropdownMenuRadioGroup({ label, value, onValueChange, children }: { label: string; value: string; onValueChange: (value: string) => void; children: ReactNode }) {
  return (
    <Menu.RadioGroup data-slot="dropdown-menu-radio-group" value={value} onValueChange={(next) => onValueChange(next as string)}>
      <GroupName>{label}</GroupName>
      {children}
    </Menu.RadioGroup>
  );
}

/** One value of a `DropdownMenuRadioGroup`: the label and a check at the end on the chosen one. The menu stays open on a pick, like a checkbox item. */
function DropdownMenuRadioItem({ value, children }: { value: string; children: string }) {
  return (
    <Menu.RadioItem
      data-slot="dropdown-menu-radio-item"
      value={value}
      closeOnClick={false}
      className="flex min-h-(--control-height) cursor-default items-center justify-between gap-6 rounded-sm px-2 outline-none select-none data-highlighted:bg-inset"
    >
      <Text variant="label">{children}</Text>
      <Menu.RadioItemIndicator className="flex data-unchecked:invisible" keepMounted>
        <Icon glyph={Check} />
      </Menu.RadioItemIndicator>
    </Menu.RadioItem>
  );
}

/** A line between groups of items (catalogue: divider). */
function DropdownMenuSeparator() {
  return <Menu.Separator data-slot="dropdown-menu-separator" className="-mx-1 my-1 h-px bg-border" />;
}

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
};
