import { useEffect, useState } from 'react';
import { Button } from './button';

const FAILED = 'lif:load-failed';
const LOADED = 'lif:loaded';

/** For a load with no place of its own to say that it failed (a menu that opens on demand): `LoadFailedNotice` shows it. */
export function reportLoadFailed(error: unknown) {
  console.error(error);
  dispatchEvent(new Event(FAILED));
}

/** Such a load has arrived: files can be fetched again, so the notice goes. */
export const reportLoaded = () => dispatchEvent(new Event(LOADED));

/** Stands once in the page: nothing until a `reportLoadFailed`, then `LoadFailed` until a `reportLoaded`. */
export function LoadFailedNotice() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const show = () => setFailed(true);
    const hide = () => setFailed(false);
    addEventListener(FAILED, show);
    addEventListener(LOADED, hide);
    return () => {
      removeEventListener(FAILED, show);
      removeEventListener(LOADED, hide);
    };
  }, []);
  return failed && <LoadFailed />;
}

/**
 * What stands where a part of the page could not be loaded (`lazyPart`): a deploy removed the files an open tab still asks for, or the
 * network failed. One line and "Reload", at the foot of the window over the page, so the rest stays usable.
 */
export function LoadFailed() {
  return (
    <div role="alert" className="pointer-events-auto fixed inset-x-3 bottom-20 z-50 mx-auto flex w-fit items-center gap-3 rounded-md border border-status-danger bg-shell p-3 text-sm text-text md:bottom-4">
      A part of the page could not be loaded.
      <Button appearance="outline" onClick={() => location.reload()}>
        Reload
      </Button>
    </div>
  );
}
