import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Text } from '@/components/ui/text';

/** A wait that is shorter than this says nothing; the content only appears. */
const SLOW_MS = 1000;
/** What the note that just left was showing: the note that takes its place (code, then data) goes on at once, without a blink. */
let left: string | undefined;

type LoadingNoteProps = {
  /** What loads, as it follows "Loading": "the board". */
  what: string;
};

/** "Loading <what>" while data or code is on the way, once that takes a second. */
export function LoadingNote({ what }: LoadingNoteProps) {
  const [slow, setSlow] = useState(false);
  const shown = useRef(false);
  useLayoutEffect(() => {
    shown.current = slow;
  }, [slow]);
  useLayoutEffect(() => {
    if (left === what) setSlow(true);
    return () => {
      if (!shown.current) return;
      left = what;
      queueMicrotask(() => (left = undefined));
    };
  }, [what]);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  // `data-loading` says from the first moment that the view is on its way: `focusMain` waits for it.
  return slow ? (
    <Text variant="body" role="status" data-loading="">
      Loading {what}
    </Text>
  ) : (
    <span hidden data-loading="" />
  );
}
