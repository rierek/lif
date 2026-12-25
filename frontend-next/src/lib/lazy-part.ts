import { createElement, lazy, useSyncExternalStore, type ComponentType, type ReactNode } from 'react';
import { LoadFailed } from '@/components/ui/load-failed';
import { connection } from '@/lib/client';

/**
 * `React.lazy` for every part that loads on demand. A part whose code does not arrive shows `LoadFailed` in its place (or what
 * `inPlace` draws); without this the error would take the whole page down. The error is logged, also the one of a module that threw
 * while it loaded. Once the connection is live again the part loads by itself and takes that place; `again` does the same on demand.
 */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>, inPlace: (props: P, again: () => Promise<void>) => ReactNode = () => createElement(LoadFailed)) {
  let failed = false;
  /** Stops the wait for the connection. */
  let stop: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const swaps = new Set<() => void>();
  const unwatch = () => {
    stop?.();
    stop = undefined;
  };
  // Loaded before it takes the place: what says that it failed stays on screen until the part is there.
  const again = () =>
    load().then(
      (Loaded) => {
        unwatch();
        failed = false;
        Part = Loaded;
        swaps.forEach((swap) => swap());
      },
      (error: unknown) => console.error(error)
    );
  const make = (): ComponentType<P> =>
    lazy(() =>
      load().then(
        (Loaded) => ({ default: Loaded }),
        (error: unknown) => {
          console.error(error);
          failed = true;
          stop ??= connection.subscribe(() => {
            if (connection.getState() === 'live') void again();
          });
          listeners.forEach((listener) => listener());
          return { default: ((props: P) => inPlace(props, again)) as ComponentType<P> };
        }
      )
    );
  let Part = make();
  const subscribe = (swap: () => void) => {
    swaps.add(swap);
    return () => void swaps.delete(swap);
  };
  const LazyPart = (props: P) => createElement(useSyncExternalStore(subscribe, () => Part) as ComponentType<P>, props);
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
