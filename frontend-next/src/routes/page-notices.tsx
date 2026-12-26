import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PageNotice } from '@/components/ui/page-notice';
import { hasUnsaved, usePageStatus } from '@/lib/page-check';
import { basepath } from '@/lib/paths';

const HINT_KEY = 'lif.install-hint';

/** Whether this is a phone browser that was not asked before: the installed app runs in its own display mode. */
function wantsInstallHint(): boolean {
  // `standalone` is what iOS sets in an installed app; lib.dom does not know it.
  const ios: Navigator & { standalone?: boolean } = navigator;
  if (!matchMedia('(pointer: coarse)').matches || matchMedia('(display-mode: standalone)').matches || ios.standalone) return false;
  try {
    return localStorage.getItem(HINT_KEY) === null;
  } catch {
    return false;
  }
}

/**
 * The one notice of the app, the first that applies: signed out with unsaved text (else the page reloads into the sign-in page
 * at once), a new server version, the install hint of a phone.
 */
export function PageNotices({ phone }: { phone: boolean }) {
  const { history } = useRouter();
  const { signedOut, newer } = usePageStatus();
  const [held, setHeld] = useState(false);
  const [later, setLater] = useState<string>();
  const [hint, setHint] = useState(wantsInstallHint);
  const stop = useRef<() => void>(undefined);

  useEffect(() => {
    if (!signedOut) return setHeld(false);
    if (hasUnsaved()) setHeld(true);
    else location.reload();
  }, [signedOut]);

  // Leaving the form asks its own question; once the page is free, the sign-in page takes this place and returns here.
  const signIn = () => {
    const back = location.href;
    stop.current?.();
    stop.current = history.subscribe(() => {
      if (!hasUnsaved()) location.assign(back);
    });
    history.push(`${basepath === '/' ? '' : basepath}/items`);
  };
  const dismiss = () => {
    setHint(false);
    try {
      localStorage.setItem(HINT_KEY, 'dismissed');
    } catch {
      // Without storage it comes back with the next page.
    }
  };

  if (signedOut) {
    return held ? (
      <PageNotice danger role="alert" actions={<Button appearance="primary" onClick={signIn}>Sign in</Button>}>
        This device is signed out. Your text is not saved.
      </PageNotice>
    ) : null;
  }
  if (newer !== null && newer !== later) {
    return (
      <PageNotice
        actions={
          <>
            <Button appearance="primary" onClick={() => location.reload()}>
              Reload
            </Button>
            <Button onClick={() => setLater(newer)}>Later</Button>
          </>
        }
      >
        A new version of lif is ready.
      </PageNotice>
    );
  }
  return phone && hint ? (
    <PageNotice actions={<Button onClick={dismiss}>Not now</Button>}>Add lif to your home screen. Tap Share, then Add to Home Screen.</PageNotice>
  ) : null;
}
