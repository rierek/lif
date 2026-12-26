import { useEffect, useRef } from 'react';
import { createShortcutRegister } from '@/components/command-palette/shortcut-register';
import { CORE_INTERACTIONS, type CoreId, type Interaction } from './interaction-core';
import { singleKeyOff } from './single-keys';

/**
 * A dialog that asks something is open. The side sheet of an item (a Base UI drawer) and a popover (it has a side) are none. A closed
 * dialog stays in the page until the next frame: for a key it is gone, only with `closing` (the focus is about to move) it counts.
 */
export const dialogOpen = (closing = false) => {
  const open = closing ? '' : ':not([data-closed])';
  return document.querySelector(`[role="alertdialog"]${open}, [role="dialog"]:not([data-swipe-direction]):not([data-side])${open}`) !== null;
};

/**
 * The keys of the app, on the window: each id of `run` runs on its keys of the interaction map (of `interaction-core.ts`: the keys that work before anything loads). A key without Mod does nothing in a
 * text field or the Markdown editor, and an event another handler took is left alone. The ids are read once.
 */
export function useShortcuts(run: Partial<Record<CoreId, (event: KeyboardEvent) => void>>) {
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    const register = createShortcutRegister(
      (Object.keys(live.current) as CoreId[]).map((id) => ({
        id,
        keys: (CORE_INTERACTIONS as readonly Interaction[]).find((entry) => entry.id === id)!.keys!,
        run: (event: KeyboardEvent) => live.current[id]!(event)
      }))
    );
    const listen = (event: KeyboardEvent) => void (singleKeyOff(event) || register.handle(event));
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
}
