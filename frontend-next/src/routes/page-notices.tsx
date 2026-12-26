import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PageNotice } from '@/components/ui/page-notice';
import { ProjectNameDocument } from '@/graphql/views/generated';
import { client } from '@/lib/client';
import { dropTabCopies, foundSignedOut, holdsCopy, keepCopies, onSignedOut, setProject, signedOutSinceLoad, useWaitingCopy, useWaitingCount } from '@/lib/form-copy';
import { lazyPart } from '@/lib/lazy-part';
import { discardUnsaved, hasBoxText, hasUnsaved, pageBack, reloadSignedOut, usePageStatus } from '@/lib/page-check';

const CopyNotice = lazyPart(() => import('@/routes/form-copy-notice').then((m) => m.FormCopyNotice));

const HINT_KEY = 'lif.install-hint';
/** How often a signed-out page looks whether the typed text is gone. */
const LOOK_MS = 500;

/** The sign-in page shows its line about kept text where the query of the address asked for holds this word (`internal/commands/serve_signin.go`). */
const KEPT = 'text-kept';
const query = () => (location.search ? location.search.slice(1).split('&') : []);
/** By its name only: a server that rewrites the query writes `text-kept=`. */
const isKept = (part: string) => part.split('=')[0] === KEPT;
// The path too: a bare query or fragment would resolve against the `<base>` of the page. Past the router, which would follow the
// new query on a page that is about to leave.
const address = (parts: readonly string[]) => History.prototype.replaceState.call(history, history.state, '', `${location.pathname}${parts.length ? `?${parts.join('&')}` : ''}${location.hash}`);
// Left over from the way through the sign-in page.
if (typeof location !== 'undefined' && query().some(isKept)) address(query().filter((part) => !isKept(part)));
/** Before a signed-out page reloads: the browser asks nothing about text that has a copy, and the sign-in page is told of it. */
const toSignIn = () => {
  foundSignedOut();
  discardUnsaved();
  if (holdsCopy() && !query().some(isKept)) address([...query(), KEPT]);
};
/** After "Sign out" elsewhere: nothing typed here stays, and the page leaves without a question. */
const leaveSignedOut = () => {
  // Nothing stays to be read while the reload waits, or where the person stops it: also not the sheets outside the app's root.
  document.documentElement.style.display = 'none';
  dropTabCopies();
  discardUnsaved();
  location.reload();
};

/** Whether all typed text comes back after a reload: the copies are written now, and no box without one holds any. */
const covered = () => !hasBoxText() && keepCopies();
/** Goes where the text comes back from: its copy is written first, and the browser asks nothing. */
const leave = (before: () => void = discardUnsaved) => {
  keepCopies();
  before();
  location.reload();
};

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
 * The one notice of the app, the first that applies: signed out (unless typed text would be lost, the page reloads into the sign-in page at
 * once), unsaved text of a form that is not open, a new server version, the install hint of an iPhone.
 */
export function PageNotices({ phone }: { phone: boolean }) {
  const { signedOut, newer } = usePageStatus();
  const unsaved = useWaitingCopy();
  const waiting = useWaitingCount();
  /** Signed out and still here: with text to lose, or because a reload did not help. */
  const [stays, setStays] = useState<'text' | 'kept' | 'braked'>();
  /** The reload that was asked for while text is unsaved; the notice then asks whether to drop it. */
  const [asked, setAsked] = useState(false);
  const [later, setLater] = useState<string>();
  const [hint, setHint] = useState(wantsInstallHint);
  /** After "Keep editing" the button that asked takes the focus again. */
  const returns = useRef(false);
  const refocus = useCallback((button: HTMLButtonElement | null) => {
    if (!button || !returns.current) return;
    returns.current = false;
    button.focus();
  }, []);

  // The name of the project goes into the copies; without an answer they go without it.
  useEffect(() => {
    void client
      .query(ProjectNameDocument, {})
      .toPromise()
      .then(({ data }) => data && setProject(data.projectName));
  }, []);
  // "Sign out" in another tab.
  useEffect(() => onSignedOut(leaveSignedOut), []);

  // The question goes with the text it is about: a form that is saved or dropped meanwhile leaves nothing to ask.
  useEffect(() => {
    if (!asked) return;
    const timer = setInterval(() => {
      if (!hasUnsaved()) setAsked(false);
    }, LOOK_MS);
    return () => clearInterval(timer);
  }, [asked]);

  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      // A page out of the browser's memory heard no "Sign out" either: one from before it goes as the other tabs did.
      if (signedOutSinceLoad()) leaveSignedOut();
      else pageBack();
    };
    addEventListener('pageshow', back);
    return () => removeEventListener('pageshow', back);
  }, []);
  useEffect(() => {
    if (!signedOut) return setStays(undefined);
    // A lost phone must not go on showing items: the page leaves unless that would cost typed text. Looked at again and again:
    // a box that is saved or dropped leaves no reason to stay.
    const look = () => {
      const typed = hasUnsaved();
      if (typed && !covered()) return setStays('text');
      // The text has a copy: the browser asks nothing.
      if (reloadSignedOut(toSignIn)) clearInterval(timer);
      else setStays(typed ? 'kept' : 'braked');
    };
    const timer = setInterval(look, LOOK_MS);
    look();
    return () => clearInterval(timer);
  }, [signedOut]);

  /** iOS asks nothing before a reload, so the app asks about text that a reload would lose. */
  const goes = signedOut ? toSignIn : undefined;
  const reload = () => (hasUnsaved() && !covered() ? setAsked(true) : leave(goes));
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
            {/* The question takes the place of the button that asked, and its focus. */}
            <Button
              autoFocus
              onClick={() => {
                returns.current = true;
                setAsked(false);
              }}
            >
              Keep editing
            </Button>
            <Button
              appearance="danger"
              onClick={() => leave(goes)}
            >
              Discard
            </Button>
          </>
        }
      >
        {signedOut ? 'Discard the text that cannot be kept and sign in?' : 'Discard the text that cannot be kept and reload?'}
      </PageNotice>
    );
  }
  if (signedOut) {
    return stays ? (
      <PageNotice key="signed-out" danger role="alert" actions={<Button ref={refocus} appearance="primary" onClick={reload}>Sign in</Button>}>
        {stays === 'text' ? 'This device is signed out. Copy your text, then sign in.' : stays === 'kept' ? 'This device is signed out. Your text is kept.' : 'This device is signed out.'}
      </PageNotice>
    ) : null;
  }
  if (unsaved !== null) {
    return (
      <Suspense fallback={null}>
        <CopyNotice key={unsaved} id={unsaved} more={waiting - 1} />
      </Suspense>
    );
  }
  if (newer !== null && newer !== later) {
    return (
      <PageNotice
        key="version"
        actions={
          <>
            <Button ref={refocus} appearance="primary" onClick={reload}>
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
