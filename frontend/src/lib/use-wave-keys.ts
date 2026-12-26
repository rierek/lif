import { useEffect, useRef } from 'react';
import { interaction, type InteractionId } from '@/lib/interactions';
import { arrowKey, singleKeyOff } from '@/lib/single-keys';
import { dialogOpen } from '@/lib/use-shortcuts';

export type WaveKey = Extract<InteractionId, `waves.${string}`>;

/** Where a key was pressed: on a card, on an arrow, on the bar above the board, on the page itself or somewhere else. */
export type WaveKeyAt = 'card' | 'arrow' | 'bar' | 'page' | 'elsewhere';

// The first that takes a key has it: Backspace removes on an arrow and goes up from a card.
const WAVE_KEYS: readonly WaveKey[] = [
  'waves.wave',
  'waves.across',
  'waves.ends',
  'waves.open',
  'waves.into',
  'waves.draw',
  'waves.arrow-previous',
  'waves.arrow-next',
  'waves.remove',
  'waves.parent',
  'waves.fit',
  'waves.path',
  'waves.escape'
];

function placeOf(from: Element, canvas: HTMLElement): WaveKeyAt {
  if (from === document.body) return 'page';
  if (from.closest('[data-dependency-bar]')) return 'bar';
  // A button or link on the board (the credit of React Flow) keeps its keys.
  if (!canvas.contains(from)) return 'elsewhere';
  return from.closest('.react-flow__node') ? 'card' : from.closest('.react-flow__edge') ? 'arrow' : 'elsewhere';
}

/** The keys that write, open or navigate: they act once, however long they are held. */
const ONCE: readonly WaveKey[] = ['waves.open', 'waves.into', 'waves.parent', 'waves.draw', 'waves.remove', 'waves.escape'];

/**
 * The keys of the Waves board, those of the interaction map. They work with the focus on a card or arrow of `canvas` or on the page
 * itself, and go before the keys of the app (so `c` is not "New child" here). On the bar above the board only Escape works, so no
 * key removes from a button. Escape reaches `run` from everywhere, so a drawing ends before the drawer closes; a field of the drawer
 * keeps it for itself. `run` says whether it took the key.
 */
export function useWaveKeys(canvas: HTMLElement | null, run: (id: WaveKey, key: string, at: WaveKeyAt) => boolean) {
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    if (!canvas) return;
    const listen = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.isComposing || singleKeyOff(event)) return;
      // A German keyboard needs AltGr for the brackets.
      if ((event.ctrlKey || event.altKey) && event.key !== '[' && event.key !== ']') return;
      const arrow = event.key === 'ArrowUp' || event.key === 'ArrowDown';
      if (event.shiftKey && !arrow) return;
      const key = event.shiftKey ? `Shift+${event.key}` : arrowKey(event);
      const target = event.target as Element;
      const at = placeOf(target, canvas);
      // Escape in a field of the drawer is the field's step: it closes its list or itself first.
      if (at === 'elsewhere' && (key !== 'Escape' || (target.matches('input, textarea, [contenteditable="true"]') && target.closest('[role="dialog"]')))) return;
      if (dialogOpen() || document.querySelector('[role="menu"], [role="dialog"][data-side]')) return;
      // Also from a button of the bar, which the browser would press again with each repeat.
      if (event.repeat && ONCE.some((id) => interaction(id).keys!.includes(key))) return event.preventDefault();
      if (at === 'bar' && key !== 'Escape') return;
      for (const id of WAVE_KEYS) {
        if (!interaction(id).keys!.includes(key) || !live.current(id, key, at)) continue;
        event.preventDefault();
        return;
      }
    };
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, [canvas]);
}
