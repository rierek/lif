import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from 'react';
import { flushSync } from 'react-dom';
import { firstTarget, keptTarget, type NavLane } from '@/lib/board';
import { BOARD_REVEAL, type Reveal } from '@/lib/use-return-focus';

/**
 * Where "Show all in the list" left a board, by the address it had: Back returns there, once. `current` is the card to give the
 * focus, `status` the one a phone had picked.
 */
export const boardPlaces = new Map<string, { scroll?: { left: number; top: number }; current?: string; status?: string }>();

/** The button of a card or lane head of the board in `box`, and the key of the card or head an element stands in. */
export const targetOf = (box: Element, key: string) => box.querySelector<HTMLElement>(`[data-board-key="${CSS.escape(key)}"] [data-board-target]`);
export const keyOf = (from: Element) => from.closest('[data-board-key]')?.getAttribute('data-board-key') ?? undefined;

/**
 * The focus of a board, grid or list. `stop` is the current card or lane head: the one that had the focus last, wherever it goes,
 * its neighbour when it is gone, and the item of the drawer once one opens, so the focus can return to it from anywhere. A card
 * that moves is a new node: when the old one had the focus and nothing else took it, the new one gets it.
 */
export function useBoardFocus(box: HTMLElement | null, nav: readonly NavLane[], openId: string | null) {
  const [current, setCurrent] = useState<string | null>(null);
  const previous = useRef(nav);
  const stop = current === null ? firstTarget(nav) : keptTarget(previous.current, nav, current);
  useLayoutEffect(() => {
    previous.current = nav;
    if (current !== null && stop !== current) setCurrent(stop ?? null);
  });
  useEffect(() => {
    if (openId && nav.some((lane) => lane.open && lane.cells.some((cell) => cell.includes(openId)))) setCurrent(openId);
  }, [openId]);

  // A card asked for from outside (`reveal`) is drawn, takes the focus and comes into view, wherever the board is scrolled.
  const latest = useRef(nav);
  latest.current = nav;
  useEffect(() => {
    if (!box) return;
    const onReveal = (event: Event) => {
      const to = (event as CustomEvent<Reveal>).detail;
      const lanes = latest.current.filter((lane) => lane.open);
      const key =
        typeof to === 'string'
          ? lanes.some((lane) => lane.cells.some((cell) => cell.includes(to)))
            ? to
            : undefined
          : (lanes.map((lane) => lane.cells[to.column]?.[0]).find(Boolean) ?? firstTarget(latest.current));
      if (!key) return;
      flushSync(() => setCurrent(key));
      const target = targetOf(box, key);
      target?.focus({ preventScroll: true });
      target?.closest('[data-board-key]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (target) event.preventDefault();
    };
    window.addEventListener(BOARD_REVEAL, onReveal);
    return () => window.removeEventListener(BOARD_REVEAL, onReveal);
  }, [box]);

  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (!box || !focused.current || focused.current.isConnected) return;
    focused.current = null;
    if (stop && (document.activeElement === null || document.activeElement === document.body)) targetOf(box, stop)?.focus();
  });
  /** Takes the focus events of the box; returns the key of the card or head they belong to. */
  const onFocus = (event: FocusEvent) => {
    const inside = event.currentTarget.contains(event.target);
    // A menu of a card or lane head is drawn outside the box and its focus events arrive here too: they are its card's.
    const from = inside ? event.target : event.currentTarget.querySelector('[data-popup-open]');
    const key = from ? keyOf(from) : undefined;
    if (!key) return undefined;
    focused.current = inside ? event.target : targetOf(event.currentTarget, key);
    setCurrent(key);
    return key;
  };
  const onBlur = ({ currentTarget, target }: FocusEvent) => {
    // A node that React takes out blurs too: only one that is still there was left. A menu of the card, also one opened from the
    // card and not from its button, keeps the focus the card's.
    queueMicrotask(() => {
      if (focused.current === target && target.isConnected && !currentTarget.contains(document.activeElement) && !currentTarget.querySelector('[data-popup-open]'))
        focused.current = null;
    });
  };
  return { stop, setCurrent, onFocus, onBlur };
}
