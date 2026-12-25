import { useEffect, useRef } from 'react';
import { interaction, type InteractionId } from '@/lib/interactions';
import { dialogOpen } from '@/lib/use-shortcuts';

export type WaveKey = Extract<InteractionId, `waves.${string}`>;

const WAVE_KEYS: readonly WaveKey[] = ['waves.wave', 'waves.across', 'waves.ends', 'waves.open', 'waves.into', 'waves.parent', 'waves.fit', 'waves.path', 'waves.escape'];

/**
 * The keys of the Waves board, those of the interaction map. They work with the focus on a card of `canvas` or on the page itself,
 * and go before the keys of the app (so `c` is not "New child" here). `run` says whether it took the key.
 */
export function useWaveKeys(canvas: HTMLElement | null, run: (id: WaveKey, key: string) => boolean) {
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    if (!canvas) return;
    const listen = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing) return;
      const from = event.target as Element;
      // The focus of a card or of nothing: a button or link (the credit of React Flow, an alert) keeps its keys.
      if (from !== document.body && !(canvas.contains(from) && from.closest('.react-flow__node'))) return;
      if (dialogOpen() || document.querySelector('[role="menu"], [role="dialog"][data-side]')) return;
      const id = WAVE_KEYS.find((entry) => interaction(entry).keys!.includes(event.key));
      if (id && live.current(id, event.key)) event.preventDefault();
    };
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, [canvas]);
}
