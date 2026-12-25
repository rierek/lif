import { useEffect, useState } from 'react';
import { Text } from '@/components/ui/text';

/** A wait that is shorter than this says nothing; the content only appears. */
const SLOW_MS = 1000;

type LoadingNoteProps = {
  /** What loads, as it follows "Loading": "the board". */
  what: string;
};

/** "Loading <what>" while data or code is on the way, once that takes a second. */
export function LoadingNote({ what }: LoadingNoteProps) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    slow && (
      <Text variant="body" role="status">
        Loading {what}
      </Text>
    )
  );
}
