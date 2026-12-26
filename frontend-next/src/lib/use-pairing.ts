import { useEffect, useState } from 'react';
import { cancelCode, codeState, createCode } from '@/lib/devices';

export type PairingView =
  | { step: 'loading' }
  | { step: 'waiting'; code: string; url: string; expires: number }
  | { step: 'paired'; name: string }
  | { step: 'expired' | 'locked' | 'silent' };

/** How often the open dialog asks what became of the code. */
const POLL_MS = 2000;

// One request after the other: a code ended by a closed dialog never ends the code of the next one.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(step: () => Promise<T>): Promise<T> {
  const next = queue.then(step, step);
  queue = next;
  return next;
}

/** The pairing code while the dialog is `open`: made when it opens, asked for every 2 s, ended when it closes. */
export function usePairing(open: boolean) {
  const [view, setView] = useState<PairingView>({ step: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let over = false;
    let timer: ReturnType<typeof setTimeout>;
    setView({ step: 'loading' });
    const silent = () => {
      if (!over) setView({ step: 'silent' });
    };
    // One request that fails says little on a phone link: the next one decides.
    let failed = false;
    const again = () => {
      if (!over) timer = setTimeout(() => void ask().catch(missed), POLL_MS);
    };
    const missed = () => {
      if (failed) return silent();
      failed = true;
      again();
    };
    const ask = async () => {
      const answer = await codeState();
      if (over) return;
      failed = false;
      if (answer.state === 'waiting') again();
      else if (answer.state === 'used') setView({ step: 'paired', name: answer.device.name });
      // `none`: the server restarted or another dialog ended the code.
      else setView({ step: answer.state === 'locked' ? 'locked' : 'expired' });
    };
    void inTurn(createCode).then(({ code, url, expiresIn }) => {
      if (over) return;
      setView({ step: 'waiting', code, url, expires: Date.now() + expiresIn * 1000 });
      again();
    }, silent);
    // A closed or reloaded tab runs no cleanup; the code ends here then.
    const leave = () => void cancelCode().catch(() => {});
    addEventListener('pagehide', leave);
    return () => {
      over = true;
      clearTimeout(timer);
      removeEventListener('pagehide', leave);
      // Harmless once the code is used up; an unused code stops working here.
      void inTurn(cancelCode).catch(() => {});
    };
  }, [open, attempt]);

  return { view, newCode: () => setAttempt((n) => n + 1) };
}
