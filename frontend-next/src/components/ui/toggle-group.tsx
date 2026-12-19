import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup as BaseToggleGroup } from '@base-ui/react/toggle-group';
import type { Glyph } from '@/lib/glyphs';
import { Button } from './button';

export interface ToggleOption {
  value: string;
  /** The visible text; for an option with `icon` alone it is the accessible name and the tooltip. */
  label: string;
  /** Shows the option as an icon button; `label` then names it. */
  icon?: Glyph;
  'data-testid'?: string;
}

interface ToggleGroupProps {
  /** The accessible name of the group. */
  label: string;
  options: readonly ToggleOption[];
  /** The pressed values: one for a single choice, any number with `multiple`. */
  value: readonly string[];
  onValueChange: (value: string[]) => void;
  /** Several options may be pressed at once. A single choice never lets go of its last value. */
  multiple?: boolean;
}

// The selected look (owner pick, 2026-12-19): a grey wash, the brand colour stays for primary actions. In a narrow
// container (the toolbar row on a phone) a text option gives up some padding.
const OPTION = 'rounded-none data-pressed:bg-inset data-pressed:text-text @max-md:data-[variant=text]:px-1.5';

/**
 * Pressable options in one frame (a single choice like a segmented control, or several switches). The group owns the
 * frame, the spacing and the selected look, a grey wash; the options are Buttons without a look of their own for it.
 * Arrow keys move between the options, Tab enters and leaves the group.
 */
export function ToggleGroup({ label, options, value, onValueChange, multiple = false }: ToggleGroupProps) {
  return (
    <BaseToggleGroup
      aria-label={label}
      value={value}
      multiple={multiple}
      onValueChange={(next: string[]) => (multiple || next.length > 0) && onValueChange(next)}
      className="inline-flex overflow-hidden rounded-md border border-border-strong bg-canvas"
    >
      {options.map((option) => (
        <Toggle
          key={option.value}
          value={option.value}
          data-testid={option['data-testid']}
          render={
            option.icon ? (
              <Button icon={option.icon} label={option.label} className={OPTION} />
            ) : (
              <Button className={OPTION}>{option.label}</Button>
            )
          }
        />
      ))}
    </BaseToggleGroup>
  );
}
