import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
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

export interface LoadFailedProps {
  /** Adds "Try again": loads the part anew; it takes this place when that works. */
  onRetry?: () => Promise<void>;
  /** Adds "Close", and Escape does the same (not from a text field): leaves what the part stood for. */
  onClose?: () => void;
  /** The element the notice stands in (the side column of the drawer). Without it, it lies at the foot of the window over the page. */
  slot?: HTMLElement | null;
}

/**
 * What stands where a part of the page could not be loaded (`lazyPart`): a deploy removed the files an open tab still asks for, or the
 * network failed. One line and its buttons. "Reload" asks the server first: without an answer the browser would show its error page.
 */
export function LoadFailed({ onRetry, onClose, slot }: LoadFailedProps) {
  const [trying, setTrying] = useState(false);
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    if (!onClose) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      onClose();
    };
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, [onClose]);
  const reload = () =>
    void fetch(location.href, { method: 'HEAD', cache: 'no-store' }).then(
      (answer) => (answer.ok ? location.reload() : setSilent(true)),
      () => setSilent(true)
    );
  const notice = (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-md border border-status-danger p-3 text-sm text-text',
        slot ? 'sticky top-4 bg-drawer' : 'pointer-events-auto fixed inset-x-3 bottom-20 z-50 mx-auto w-fit bg-shell md:bottom-4',
        // Other parts that failed with it (the server is down) lie at the same place: the one with a way out is on top.
        !slot && onClose && 'z-[60]'
      )}
    >
      <span>A part of the page could not be loaded.{silent && ' The server does not answer.'}</span>
      {onRetry && (
        <Button
          appearance="outline"
          disabled={trying}
          onClick={() => {
            setTrying(true);
            void onRetry().finally(() => setTrying(false));
          }}
        >
          Try again
        </Button>
      )}
      <Button appearance="outline" onClick={reload}>
        Reload
      </Button>
      {onClose && (
        <Button appearance="outline" onClick={onClose}>
          Close
        </Button>
      )}
    </div>
  );
  return slot ? createPortal(notice, slot) : notice;
}
