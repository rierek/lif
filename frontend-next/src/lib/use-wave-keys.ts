import { useEffect, useRef } from 'react';
import { interaction, type InteractionId } from '@/lib/interactions';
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

/**
 * The keys of the Waves board, those of the interaction map. They work with the focus on a card or arrow of `canvas` or on the page
 * itself, and go before the keys of the app (so `c` is not "New child" here). On the bar above the board only Escape and the keys
 * that remove work. Escape reaches `run` from everywhere, so a drawing ends before the drawer closes. `run` says whether it took
 * the key.
 */
export function useWaveKeys(canvas: HTMLElement | null, run: (id: WaveKey, key: string, at: WaveKeyAt) => boolean) {
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    if (!canvas) return;
    const listen = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.isComposing) return;
      // A German keyboard needs AltGr for the brackets.
      if ((event.ctrlKey || event.altKey) && event.key !== '[' && event.key !== ']') return;
      const arrow = event.key === 'ArrowUp' || event.key === 'ArrowDown';
      if (event.shiftKey && !arrow) return;
      const key = event.shiftKey ? `Shift+${event.key}` : event.key;
      const at = placeOf(event.target as Element, canvas);
      if (key !== 'Escape' && (at === 'elsewhere' || (at === 'bar' && key !== 'Delete' && key !== 'Backspace'))) return;
      if (dialogOpen() || document.querySelector('[role="menu"], [role="dialog"][data-side]')) return;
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
