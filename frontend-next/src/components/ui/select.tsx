import { ChevronDown } from 'lucide-react';
import { Icon } from './icon';

/** A titled group of choices (`<optgroup>`). An empty group is left out. */
export interface SelectGroup {
  label: string;
  options: readonly { value: string; label: string }[];
}

type SelectProps = {
  /** The accessible name; the field shows no label of its own. */
  label: string;
  /** The choices in groups, in order. */
  groups: readonly SelectGroup[];
  /** The chosen value. */
  value: string;
  /** Called with the value a person picks. */
  onValueChange: (value: string) => void;
  /** Shown, and the field disabled, when no group has a choice. */
  placeholder?: string;
  /** The field cannot be used. */
  disabled?: boolean;
};

/** One choice from a list, the native `<select>` with its option groups and a chevron; `--control-height` high, so 44 px under a coarse pointer. */
export function Select({ label, groups, value, onValueChange, placeholder = 'Nothing to choose', disabled = false }: SelectProps) {
  const shown = groups.filter((group) => group.options.length > 0);
  const empty = shown.length === 0;
  return (
    <span className="relative inline-flex w-44 min-w-0 items-center max-md:w-auto max-md:flex-1">
      <select
        aria-label={label}
        value={empty ? '' : value}
        disabled={empty || disabled}
        onChange={(event) => onValueChange(event.target.value)}
        className="h-(--control-height) w-full min-w-0 cursor-pointer appearance-none truncate rounded-md border border-border-strong bg-canvas pr-8 pl-2.5 text-sm font-medium text-text hover:bg-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-default disabled:opacity-60"
      >
        {empty && <option value="">{placeholder}</option>}
        {shown.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2 flex text-text-faint">
        <Icon glyph={ChevronDown} size="small" />
      </span>
    </span>
  );
}
