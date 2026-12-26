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
    const ask = async () => {
      const answer = await codeState();
      if (over) return;
      if (answer.state === 'waiting') timer = setTimeout(() => void ask().catch(silent), POLL_MS);
      else if (answer.state === 'used') setView({ step: 'paired', name: answer.device.name });
      // `none`: the server restarted or another dialog ended the code.
      else setView({ step: answer.state === 'locked' ? 'locked' : 'expired' });
    };
    void inTurn(createCode).then(({ code, url, expires }) => {
      if (over) return;
      setView({ step: 'waiting', code, url, expires: Date.parse(expires) });
      timer = setTimeout(() => void ask().catch(silent), POLL_MS);
    }, silent);
    return () => {
      over = true;
      clearTimeout(timer);
      // Harmless once the code is used up; an unused code stops working here.
      void inTurn(cancelCode).catch(() => {});
    };
  }, [open, attempt]);

  return { view, newCode: () => setAttempt((n) => n + 1) };
}
