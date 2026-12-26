import { Suspense, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PageNotice } from '@/components/ui/page-notice';
import { dropOpenCopies, useWaitingCopy } from '@/lib/form-copy';
import { lazyPart } from '@/lib/lazy-part';
import { checkPage, discardUnsaved, hasUnsaved, reloadSignedOut, usePageStatus } from '@/lib/page-check';

const CopyNotice = lazyPart(() => import('@/routes/form-copy-notice').then((m) => m.FormCopyNotice));

const HINT_KEY = 'lif.install-hint';
/** How often a signed-out page looks whether the typed text is gone. */
const LOOK_MS = 500;

/** Whether this is an iPhone browser that was not asked before. `standalone` exists on iOS only; it is `true` in the installed app. */
function wantsInstallHint(): boolean {
  // lib.dom does not know the property.
  const ios: Navigator & { standalone?: boolean } = navigator;
  if (ios.standalone !== false) return false;
  try {
    return localStorage.getItem(HINT_KEY) === null;
  } catch {
    return false;
  }
}

/**
 * The one notice of the app, the first that applies: signed out (with nothing typed the page reloads into the sign-in page at
 * once), unsaved text of a form that is not open, a new server version, the install hint of an iPhone.
 */
export function PageNotices({ phone }: { phone: boolean }) {
  const { signedOut, newer } = usePageStatus();
  const unsaved = useWaitingCopy();
  /** Signed out and still here: with text to lose, or because a reload did not help. */
  const [stays, setStays] = useState<'text' | 'braked'>();
  /** The reload that was asked for while text is unsaved; the notice then asks whether to drop it. */
  const [asked, setAsked] = useState(false);
  const [later, setLater] = useState<string>();
  const [hint, setHint] = useState(wantsInstallHint);

  useEffect(() => {
    // A page the browser brought back from its memory missed what happened meanwhile.
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) void checkPage();
    };
    addEventListener('pageshow', back);
    return () => removeEventListener('pageshow', back);
  }, []);
  useEffect(() => {
    if (!signedOut) return setStays(undefined);
    // Looked at again and again: a form that is saved or dropped leaves no reason to keep the items on screen.
    const look = () => {
      if (hasUnsaved()) setStays('text');
      else if (reloadSignedOut()) clearInterval(timer);
      else setStays('braked');
    };
    const timer = setInterval(look, LOOK_MS);
    look();
    return () => clearInterval(timer);
  }, [signedOut]);

  /** iOS asks nothing before a reload, so the app asks. */
  const reload = () => (hasUnsaved() ? setAsked(true) : location.reload());
  const dismiss = () => {
    setHint(false);
    try {
      localStorage.setItem(HINT_KEY, 'dismissed');
    } catch {
      // Without storage it comes back with the next page.
    }
  };

  if (asked) {
    return (
      <PageNotice
        key="ask"
        danger
        role="alert"
        actions={
          <>
            <Button onClick={() => setAsked(false)}>Keep editing</Button>
            <Button
              appearance="danger"
              onClick={() => {
                discardUnsaved();
                dropOpenCopies();
                location.reload();
              }}
            >
              Discard
            </Button>
          </>
        }
      >
        {signedOut ? 'Discard your text and sign in?' : 'Discard your text and reload?'}
      </PageNotice>
    );
  }
  if (signedOut) {
    return stays ? (
      <PageNotice key="signed-out" danger role="alert" actions={<Button appearance="primary" onClick={reload}>Sign in</Button>}>
        {stays === 'text' ? 'This device is signed out. Copy your text, then sign in.' : 'This device is signed out.'}
      </PageNotice>
    ) : null;
  }
  if (unsaved !== null) {
    return (
      <Suspense fallback={null}>
        <CopyNotice key={unsaved} id={unsaved} />
      </Suspense>
    );
  }
  if (newer !== null && newer !== later) {
    return (
      <PageNotice
        key="version"
        actions={
          <>
            <Button appearance="primary" onClick={reload}>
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
    <PageNotice key="install" yields actions={<Button onClick={dismiss}>Not now</Button>}>
      Add lif to your home screen. Tap Share, then Add to Home Screen.
    </PageNotice>
  ) : null;
}
