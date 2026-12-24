import { useEffect, useRef } from 'react';
import { createShortcutRegister } from '@/components/command-palette/shortcut-register';
import { CORE_INTERACTIONS, type Interaction } from './interaction-core';
import type { InteractionId } from './interactions';

/** A dialog that asks something is open. The side sheet of an item (a Base UI drawer) is none. */
export const dialogOpen = () => document.querySelector('[role="alertdialog"], [role="dialog"]:not([data-swipe-direction])') !== null;

/**
 * The keys of the app, on the window: each id of `run` runs on its keys of the interaction map (of `interaction-core.ts`: the keys that work before anything loads). A key without Mod does nothing in a
 * text field or the Markdown editor, and an event another handler took is left alone. The ids are read once.
 */
export function useShortcuts(run: Partial<Record<InteractionId, (event: KeyboardEvent) => void>>) {
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    const register = createShortcutRegister(
      (CORE_INTERACTIONS as readonly Interaction[]).flatMap((entry) => {
        const id = entry.id as InteractionId;
        return entry.keys && live.current[id] ? [{ id, keys: entry.keys, run: (event: KeyboardEvent) => live.current[id]?.(event) }] : [];
      })
    );
    const listen = (event: KeyboardEvent) => void register.handle(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
}
