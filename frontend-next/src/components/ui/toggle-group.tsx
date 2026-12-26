import { Fragment, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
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
  /** The options in order: a value, the visible label (or with `icon` the name and tooltip), a test ID. */
  options: readonly ToggleOption[];
  /** The pressed values: one for a single choice, any number with `multiple`. */
  value: readonly string[];
  /** Called with the next pressed values when a person presses an option. */
  onValueChange: (value: string[]) => void;
  /** Several options may be pressed at once. A single choice never lets go of its last value. */
  multiple?: boolean;
  /** A further control for the pressed option of a single choice, drawn right after it on its ground (the column menu of the phone Board). It is a tab stop of its own, outside the arrow keys. */
  action?: ReactNode;
}

// The selected look (owner pick, 2026-12-19): a grey wash, the brand colour stays for primary actions. The wash alone
// is too faint (WCAG 1.4.11), so a pressed text option turns bold and a pressed icon option takes an inset ring. In a
// narrow container (the toolbar row on a phone) a text option gives up some padding.
const OPTION = 'rounded-none data-pressed:bg-inset data-pressed:text-text';
const TEXT_OPTION = `${OPTION} data-pressed:font-semibold @max-md:px-1.5`;
const ICON_OPTION = `${OPTION} data-pressed:ring-1 data-pressed:ring-border-strong data-pressed:ring-inset`;
// The label also renders bold, invisible and flat, so a pressed (bold) option keeps its width and the row does not jump.
const LABEL = 'inline-flex flex-col after:invisible after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-label)]';

// The keys that move the focus within the group, as a step from the focused option; Home and End jump to the ends.
const STEP: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

/**
 * Pressable options in one frame (a single choice like a segmented control, or several switches). The group owns the
 * frame, the spacing and the selected look, a grey wash; the options are Buttons without a look of their own for it.
 * Arrow keys move between the options (round the ends), Tab enters and leaves the group at one stop: the option last
 * focused, else the first pressed one, else the first. Built on the Button atom alone: the Base UI toggle group and its
 * composite focus machinery would put about 4.6 KB gzip into the first load for these few lines.
 */
export function ToggleGroup({ label, options, value, onValueChange, multiple = false, action }: ToggleGroupProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [focused, setFocused] = useState<number | null>(null);
  // The last focused option, while it still exists (the options may shrink), else the first pressed one, else the first.
  const stop = focused !== null && focused < options.length ? focused : Math.max(0, options.findIndex((option) => value.includes(option.value)));
  const press = (option: string) => {
    const on = value.includes(option);
    if (multiple) onValueChange(on ? value.filter((v) => v !== option) : [...value, option]);
    else if (!on) onValueChange([option]);
  };
  const move = (event: KeyboardEvent, index: number) => {
    const last = options.length - 1;
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? last : event.key in STEP ? (index + STEP[event.key] + options.length) % options.length : null;
    if (to === null) return;
    event.preventDefault();
    buttons.current[to]?.focus();
  };
  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-border-strong bg-canvas">
      {options.map((option, index) => {
        const on = value.includes(option.value);
        const props = {
          ref: (el: HTMLButtonElement | null) => {
            buttons.current[index] = el;
          },
          'aria-pressed': on,
          'data-pressed': on || undefined,
          'data-testid': option['data-testid'],
          tabIndex: index === stop ? 0 : -1,
          onClick: () => press(option.value),
          onFocus: () => setFocused(index),
          onKeyDown: (event: KeyboardEvent) => move(event, index)
        };
        return (
          <Fragment key={option.value}>
            {option.icon ? (
              <Button {...props} icon={option.icon} label={option.label} className={ICON_OPTION} />
            ) : (
              <Button {...props} className={TEXT_OPTION}>
                <span data-label={option.label} className={LABEL}>
                  {option.label}
                </span>
              </Button>
            )}
            {on && action && <span className="flex bg-inset">{action}</span>}
          </Fragment>
        );
      })}
    </div>
  );
}
