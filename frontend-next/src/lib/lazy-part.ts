import { createElement, lazy, type ComponentType } from 'react';
import { LoadFailed } from '@/components/ui/load-failed';

/**
 * `React.lazy` for every part that loads on demand. A part whose code does not arrive shows `LoadFailed` in its place; without this the
 * error would take the whole page down. The error is logged, also the one of a module that threw while it loaded.
 */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>) {
  let failed = false;
  const listeners = new Set<() => void>();
  const make = () =>
    lazy(() =>
      load().then(
        (Part) => ({ default: Part }),
        (error: unknown) => {
          console.error(error);
          failed = true;
          listeners.forEach((listener) => listener());
          return { default: LoadFailed as ComponentType<P> };
        }
      )
    );
  let Part = make();
  const LazyPart = (props: P) => createElement(Part as ComponentType<P>, props);
  /** After a failure the next mount loads anew (`React.lazy` would keep the failure); `true` when there was one. */
  LazyPart.retry = () => {
    if (!failed) return false;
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
