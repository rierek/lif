import { Menu } from '@base-ui/react/menu';
import { Check, ChevronRight, Minus } from 'lucide-react';
import { useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import type { Glyph } from '@/lib/glyphs';
import { cn } from '@/lib/utils';
import { CHECKBOX_BOX, CHECKBOX_BOX_ON } from './checkbox';
import { Icon } from './icon';
import { MENU_HEADING, MENU_KEY, MENU_ROW, MENU_SURFACE, MENU_TOUCH_BACKDROP } from './menu-surface';
import { singleKeysOn } from '@/lib/single-keys';
import { Text } from './text';

// After the shadcn base-nova dropdown-menu (Base UI Menu), cut to five parts and moved to the lif tokens: the menu surface
// (`menu-surface.ts`, shared with every popover), the brand tint of a highlighted item, `--radius` through `rounded-*`.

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

/** The popup of the items, on the menu surface; it aligns to the end of the trigger by default. */
function DropdownMenuContent({ children, align = 'end', side }: { children: ReactNode; align?: 'start' | 'center' | 'end'; side?: 'bottom' | 'left' }) {
  return (
    <Menu.Portal>
      <Menu.Backdrop className={MENU_TOUCH_BACKDROP} />
      <Menu.Positioner side={side} align={align} sideOffset={4} className="z-50 outline-none">
        <Menu.Popup
          data-slot="dropdown-menu-content"
          className={cn('max-h-(--available-height) max-w-[min(24rem,var(--available-width))] min-w-40 overflow-y-auto wrap-anywhere', MENU_SURFACE)}
        >
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

/** The label of a row, and under it the reason why it is off. */
function ItemText({ children, tone, off, reason, reasonId }: { children: string; tone?: 'danger'; off: boolean; reason: string | undefined; reasonId: string }) {
  return (
    <span className="grid">
      {/* Off, the label takes the faint colour of the row (`MENU_ROW`), so it is told apart from one that can be picked. */}
      {off ? (
        <span className="text-body">{children}</span>
      ) : (
        <Text variant="body" tone={tone}>
          {children}
        </Text>
      )}
      {reason !== undefined && (
        <Text variant="meta" id={reasonId}>
          {reason}
        </Text>
      )}
    </span>
  );
}

/** One action: a glyph and its label in one row, `detail` at its end. `danger` sets both in the danger colour. An action that is off shows its reason under the label. */
function DropdownMenuItem({
  glyph,
  children,
  detail,
  appearance,
  disabled,
  keys,
  keyHint,
  stays,
  onClick
}: {
  glyph?: Glyph;
  children: string;
  /** A short note at the end of the row, such as what a pick would change; it is part of the entry's name. */
  detail?: string;
  appearance?: 'danger';
  /**
   * Why the action is off: the entry takes no click and shows the reason under its label (a touch screen has no tooltip); the reason is
   * its description. `true`: off with no reason line, where `detail` already says why.
   */
  disabled?: string | true;
  /** The key that does the same outside the menu (`aria-keyshortcuts`). */
  keys?: string;
  /** A chord that does the same outside the menu, printed at the end of the row; no touch screen shows it. */
  keyHint?: string;
  /** The menu stays open after the pick, for one that changes what the other entries show. */
  stays?: boolean;
  onClick: () => void;
}) {
  const id = useId();
  const reason = typeof disabled === 'string' ? disabled : undefined;
  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      data-appearance={appearance}
      disabled={disabled !== undefined}
      aria-label={reason === undefined ? undefined : children}
      aria-describedby={reason === undefined ? undefined : id}
      aria-keyshortcuts={singleKeysOn() ? keys : undefined}
      closeOnClick={!stays}
      onClick={onClick}
      className={cn(MENU_ROW, appearance === 'danger' && 'text-status-danger', reason !== undefined && 'py-1')}
    >
      {glyph && <Icon glyph={glyph} size="small" />}
      <ItemText tone={appearance} off={disabled !== undefined} reason={reason} reasonId={id}>
        {children}
      </ItemText>
      {detail !== undefined && (
        <span className="ml-auto pl-4">
          {disabled === undefined ? <Text variant="meta">{detail}</Text> : <span className="text-meta">{detail}</span>}
        </span>
      )}
      {keyHint !== undefined && (
        <kbd aria-hidden data-single-key className={cn(MENU_KEY, 'ml-auto')}>
          {keyHint}
        </kbd>
      )}
    </Menu.Item>
  );
}

/** A row that opens a menu of its own beside the menu (catalogue: submenu): click, Enter or the right arrow; the left arrow leaves it. Off like an item, with its reason. */
function DropdownMenuSub({ glyph, label, detail, disabled, children }: { glyph?: Glyph; label: string; /** A short note at the end of the row, such as "5 of 7"; it is part of the entry's name. */ detail?: string; disabled?: string; children: ReactNode }) {
  const id = useId();
  const off = disabled !== undefined;
  return (
    <Menu.SubmenuRoot disabled={off}>
      <Menu.SubmenuTrigger
        data-slot="dropdown-menu-sub-trigger"
        disabled={off}
        aria-label={off ? label : undefined}
        aria-describedby={off ? id : undefined}
        className={cn(MENU_ROW, 'data-popup-open:bg-brand-soft', off && 'py-1')}
      >
        {glyph && <Icon glyph={glyph} size="small" />}
        <ItemText off={off} reason={disabled} reasonId={id}>
          {label}
        </ItemText>
        <span className="ml-auto flex items-center gap-2 pl-4">
          {detail !== undefined && <Text variant="meta">{detail}</Text>}
          <Icon glyph={ChevronRight} size="small" />
        </span>
      </Menu.SubmenuTrigger>
      <Menu.Portal>
        {/* At the edge of a phone the submenu keeps its distance; long labels wrap with room between the rows. */}
        <Menu.Positioner sideOffset={4} collisionPadding={8} className="z-50 outline-none">
          <Menu.Popup data-slot="dropdown-menu-sub-content" className={cn('max-h-(--available-height) max-w-[min(24rem,var(--available-width))] min-w-40 overflow-y-auto wrap-anywhere [&_[role=menuitem]]:py-1', MENU_SURFACE)}>
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.SubmenuRoot>
  );
}

/**
 * A setting that is on or off: the box of the Checkbox atom and the label. A click flips it and the menu stays open, so several
 * settings can be set in one go. The box is a drawing: the item itself is the one control, so a screen reader hears one checkbox item.
 */
function DropdownMenuCheckboxItem({
  children,
  checked,
  mixed = false,
  onCheckedChange,
  disabled,
  description,
  detail
}: {
  children: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Part of what the item covers is checked, as on an "All" item: a dash, read as mixed; a press checks all. */
  mixed?: boolean;
  /** The setting cannot change now (the last shown column stays); the label recedes by colour. */
  disabled?: boolean;
  /** What the setting does, a line under its name; it is the description of the item. */
  description?: string;
  /** A short note at the end of the row, such as a count; it is the description of the item. */
  detail?: string;
}) {
  const id = useId();
  return (
    <Menu.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      checked={checked}
      aria-checked={mixed ? 'mixed' : checked}
      onCheckedChange={(next) => onCheckedChange(next)}
      disabled={disabled}
      closeOnClick={false}
      aria-label={(description ?? detail) === undefined ? undefined : children}
      aria-describedby={(description ?? detail) === undefined ? undefined : id}
      className={cn(MENU_ROW, description !== undefined && 'py-1')}
    >
      <span aria-hidden className={cn(CHECKBOX_BOX, (checked || mixed) && CHECKBOX_BOX_ON, disabled && 'border-border text-text-faint')}>
        {(checked || mixed) && <Icon glyph={mixed ? Minus : Check} size="small" />}
      </span>
      <ItemText off={disabled === true} reason={description} reasonId={id}>
        {children}
      </ItemText>
      {detail !== undefined && (
        <span id={id} className="ml-auto pl-4">
          <Text variant="meta">{detail}</Text>
        </span>
      )}
    </Menu.CheckboxItem>
  );
}

/** The name of a group in the menu: a small muted line above its items. */
function GroupName({ children }: { children: string }) {
  return (
    <Menu.GroupLabel className={MENU_HEADING}>{children}</Menu.GroupLabel>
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

/** One value of a `DropdownMenuRadioGroup`: an optional glyph, the label and a check at the end on the chosen one. The menu stays open on a pick, like a checkbox item. */
function DropdownMenuRadioItem({ value, glyph, children }: { value: string; glyph?: Glyph; children: string }) {
  return (
    <Menu.RadioItem
      data-slot="dropdown-menu-radio-item"
      value={value}
      closeOnClick={false}
      className={cn(MENU_ROW, 'justify-between gap-6')}
    >
      <span className="flex items-center gap-2">
        {glyph && <Icon glyph={glyph} size="small" />}
        <Text variant="body">{children}</Text>
      </span>
      <Menu.RadioItemIndicator className="flex data-unchecked:invisible" keepMounted>
        <Icon glyph={Check} size="small" />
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
  DropdownMenuSub,
  DropdownMenuTrigger
};
