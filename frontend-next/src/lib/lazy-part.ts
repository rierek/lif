import { createElement, lazy, useSyncExternalStore, type ComponentType, type ReactNode } from 'react';
import { LoadFailed } from '@/components/ui/load-failed';
import { connection } from '@/lib/client';

/**
 * `React.lazy` for every part that loads on demand. A part whose code does not arrive shows `LoadFailed` in its place (or what
 * `inPlace` draws); without this the error would take the whole page down. The error is logged, also the one of a module that threw
 * while it loaded. A part with an `inPlace` (the drawer) also loads by itself once the connection is live again, and `again` does the
 * same on demand. No other part does: a dialog would open with nobody waiting for it.
 */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>, inPlace?: (props: P, again: () => Promise<void>) => ReactNode) {
  let failed = false;
  /** Stops the wait for the connection. */
  let stop: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const swaps = new Set<() => void>();
  const unwatch = () => {
    stop?.();
    stop = undefined;
  };
  /** `React.lazy` has drawn with the code. */
  let arrived = false;
  // Loaded before it takes the place: what says that it failed stays on screen until the part is there.
  const place = () =>
    load().then((Loaded) => {
      unwatch();
      failed = false;
      // Once `React.lazy` has the code it draws at once, and another type in its place would throw away what is drawn.
      if (arrived) return;
      Part = Loaded;
      swaps.forEach((swap) => swap());
    });
  const again = () => place().catch((error: unknown) => console.error(error));
  const make = (): ComponentType<P> =>
    lazy(() =>
      load().then(
        (Loaded) => {
          arrived = true;
          return { default: Loaded };
        },
        (error: unknown) => {
          console.error(error);
          failed = true;
          if (inPlace)
            stop ??= connection.subscribe(() => {
              if (connection.getState() === 'live') void again();
            });
          listeners.forEach((listener) => listener());
          return { default: (inPlace ? (props: P) => inPlace(props, again) : LoadFailed) as ComponentType<P> };
        }
      )
    );
  let Part = make();
  const subscribe = (swap: () => void) => {
    swaps.add(swap);
    return () => void swaps.delete(swap);
  };
  const LazyPart = (props: P) => createElement(useSyncExternalStore(subscribe, () => Part) as ComponentType<P>, props);
  /**
   * Loads the code and puts the part in place: its first mount then draws at once, without a fallback. A failure is the caller's.
   * Not named `preload`: the router calls that on a route component and takes its failure for a broken page.
   */
  LazyPart.place = place;
  /** After a failure the next mount loads anew (`React.lazy` would keep the failure); `true` when there was one. */
  LazyPart.retry = () => {
    if (!failed) return false;
    unwatch();
    failed = false;
    Part = make();
    return true;
  };
  /** Calls `listener` when a load fails; the return value takes it off. */
  LazyPart.onFail = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return LazyPart;
}
