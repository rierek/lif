import { useEffect, useRef } from 'react';
import { focusTitle } from '@/lib/focus-back';

/**
 * "Try again" leaves with the failure it was for, and takes the focus along. `press` asks again; once that is settled, the focus it
 * held goes to what `answer` finds, else to the page title, and a failure that comes again gives it to `button`. A failure that
 * clears by itself moves nothing.
 */
export function useRetryFocus(retry: (() => void) | undefined, failed: boolean, waiting: boolean, answer?: () => HTMLElement | null | undefined) {
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current || (!failed && waiting)) return;
    if (!failed) pressed.current = false;
    if (document.activeElement !== document.body) return;
    if (failed) return button.current?.focus();
    const target = answer?.();
    if (target) target.focus();
    else focusTitle();
  }, [failed, waiting]);
  const press = () => {
    pressed.current = true;
    // A press anywhere else gives the claim up: the person has moved on, and a failure that clears later by itself moves nothing.
    addEventListener('pointerdown', () => (pressed.current = false), { once: true, capture: true });
    retry?.();
  };
  return { button, press };
}
