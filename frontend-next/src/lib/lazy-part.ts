import { lazy, type ComponentType } from 'react';
import { LoadFailed } from '@/components/ui/load-failed';

/**
 * `React.lazy` for every part that loads on demand. A part whose code does not arrive shows `LoadFailed` in its place; without this the
 * error would take the whole page down.
 */
export const lazyPart = <P extends object>(load: () => Promise<ComponentType<P>>) =>
  lazy(() =>
    load().then(
      (Part) => ({ default: Part }),
      () => ({ default: LoadFailed as ComponentType<P> })
    )
  );
