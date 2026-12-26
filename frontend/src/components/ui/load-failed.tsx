import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { answers } from '@/lib/page-check';
import { pressUnder } from '@/lib/press-under';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { PageNotice } from './page-notice';
import { MESSAGES_ID } from './toast-region';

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
  /** What the failed part was to open: the notice then stands in the drawer's place. Without it: one line at the foot of the window. */
  drawer?: {
    /** The title of the item, or its ID. */
    title: string;
    /** The side column of the drawer; `null` where the drawer is a sheet. */
    slot: HTMLElement | null;
    /** "Try again": loads the part anew; it takes this place when that works. */
    onRetry: () => Promise<void>;
    /** "Close", and Escape does the same (not from a text field). */
    onClose: () => void;
  };
}

/** Takes everything in `root` out of the page but `kept` and what holds it, and returns what it took; without `kept`, `root` itself. */
function inertAllBut(kept: HTMLElement | null | undefined, root: HTMLElement | null): HTMLElement[] {
  const parts: HTMLElement[] = [];
  if (!kept && root) parts.push(root);
  for (let node = kept; node && node !== root; node = node.parentElement) {
    for (const other of node.parentElement?.children ?? []) if (other !== node) parts.push(other as HTMLElement);
  }
  const taken = parts.filter((part) => !part.inert);
  for (const part of taken) part.inert = true;
  return taken;
}

/**
 * What stands where a part of the page could not be loaded (`lazyPart`): a deploy removed the files an open tab still asks for, or the
 * network failed. A part of the page gets one line and "Reload". The drawer gets its title, the reason, "Try again" and "Close", in
 * its own place; "Reload" joins them once "Try again" has failed. "Reload" asks the server first.
 */
export function LoadFailed({ drawer }: LoadFailedProps) {
  const [trying, setTrying] = useState(false);
  const [tried, setTried] = useState(false);
  /** The server's last word: `true` it did not answer, `undefined` not asked yet. */
  const [silent, setSilent] = useState<boolean>();
  const onClose = drawer?.onClose;
  const sheet = drawer !== undefined && !drawer.slot;
  const retry = useRef<HTMLButtonElement>(null);
  // As a sheet it covers the page: the focus goes to "Try again" and the page leaves the tab order, as under the drawer. The
  // messages stay, they stand over it; and a press on the search box reaches it.
  useEffect(() => {
    if (!sheet) return;
    const taken = inertAllBut(document.getElementById(MESSAGES_ID)?.parentElement, document.getElementById('root'));
    // A press on what left the page arrives at what holds it.
    const press = (event: MouseEvent) => {
      if (event.isTrusted && (event.target as Element).querySelector('[data-over-sheet]')) pressUnder(event);
    };
    document.addEventListener('click', press);
    const opener = document.activeElement;
    retry.current?.focus();
    return () => {
      document.removeEventListener('click', press);
      for (const part of taken) part.inert = false;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [sheet]);
  // The drawer's notice says why: asked when it appears and after each try.
  const asks = drawer !== undefined && !trying;
  useEffect(() => {
    if (asks) void answers().then((ok) => setSilent(!ok));
  }, [asks]);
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
  const reload = (
    <Button
      appearance="outline"
      onClick={() => void answers().then((ok) => (ok ? location.reload() : setSilent(true)))}
    >
      Reload
    </Button>
  );
  if (!drawer) return <PageNotice danger role="alert" actions={reload}>A part of the page could not be loaded.{silent && ' The server does not answer.'}</PageNotice>;
  const notice = (
    <div
      role="alert"
      className={cn(
        'flex flex-col gap-3 bg-drawer text-sm text-text',
        // As a sheet it takes the place the drawer opens in, over everything that failed with it.
        drawer.slot ? 'sticky top-4 rounded-md border border-status-danger p-4' : 'pointer-events-auto fixed inset-x-0 top-[calc(3rem+env(safe-area-inset-top))] bottom-(--notices-cover,0px) z-40 overflow-y-auto rounded-t-md border-t border-status-danger pt-6 pr-[max(1.5rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))]'
      )}
    >
      <p className="wrap-break-word">
        “{drawer.title}” could not be opened.{silent !== undefined && (silent ? ' The server does not answer.' : ' A part of the app did not load.')}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          ref={retry}
          appearance="primary"
          // Not `disabled`: the button keeps the focus while it tries.
          aria-disabled={trying}
          onClick={() => {
            if (trying) return;
            setTrying(true);
            void drawer.onRetry().finally(() => {
              setTrying(false);
              setTried(true);
            });
          }}
        >
          Try again
        </Button>
        <Button appearance="outline" onClick={drawer.onClose}>
          Close
        </Button>
        {tried && reload}
      </div>
    </div>
  );
  return createPortal(notice, drawer.slot ?? document.body);
}
