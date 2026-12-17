import { Menu } from '@base-ui/react/menu';
import { useId, useState, type ReactNode } from 'react';
import { ReasonText } from '@/components/item-edit/write-notice';

export const POPUP = 'z-50 max-h-[min(28rem,70vh)] min-w-44 overflow-auto rounded-md border border-border bg-popover p-1 text-sm text-text shadow-md outline-none';
export const ITEM = 'flex min-h-8 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1 outline-none data-highlighted:bg-inset';
const TRIGGER =
  'inline-flex min-h-6 items-center gap-1 rounded-sm px-1 text-xs text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-70';

/** One choice of a menu: the value it writes and what it shows. */
export interface ValueChoice {
  value: string;
  content: ReactNode;
}

const Check = () => (
  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 shrink-0 fill-none stroke-current stroke-2">
    <path d="M3 8.5l3.5 3.5L13 4.5" />
  </svg>
);

/**
 * A field of the item as a button that opens a menu of choices, the current one checked. A pick calls `onPick` with its value.
 * While `disabledReason` holds a text the button stays the same element, so the focus stays on it: it is `aria-disabled`, opens
 * nothing, and names the reason (tooltip, and `aria-describedby` for assistive technology).
 */
export function ValueMenu({
  label,
  face,
  value,
  choices,
  onPick,
  disabledReason,
  testId,
  children
}: {
  /** The name of the field, for assistive technology and the menu: "Status". */
  label: string;
  /** The text the button shows, so its name contains it. */
  face: string;
  value: string;
  choices: readonly ValueChoice[];
  onPick: (value: string) => void;
  disabledReason: string | null;
  testId: string;
  /** The button's face: the current value. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const reasonId = useId();
  const off = disabledReason !== null;
  return (
    <Menu.Root open={open && !off} onOpenChange={(next) => setOpen(next && !off)}>
      <Menu.Trigger
        aria-label={`${label}: ${face}`}
        aria-disabled={off || undefined}
        aria-describedby={off ? reasonId : undefined}
        title={disabledReason ?? undefined}
        data-testid={testId}
        className={TRIGGER}
      >
        {children}
      </Menu.Trigger>
      {off && <ReasonText id={reasonId} text={disabledReason} />}
      <Menu.Portal>
        <Menu.Positioner align="start" sideOffset={4} className="z-50">
          <Menu.Popup aria-label={label} className={POPUP}>
            <Menu.RadioGroup value={value} onValueChange={(next) => onPick(String(next))}>
              {choices.map((choice) => (
                <Menu.RadioItem key={choice.value} value={choice.value} closeOnClick className={ITEM}>
                  <span className="grid size-4 place-items-center">
                    <Menu.RadioItemIndicator>
                      <Check />
                    </Menu.RadioItemIndicator>
                  </span>
                  {choice.content}
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
