import { useEffect, useState } from 'react';
import { Text } from '@/components/ui/text';

/** A wait that is shorter than this says nothing; the board only appears. */
const SLOW_MS = 1000;

/** "Loading waves" while the board or its code is on the way, once that takes a second. */
export function WaveLoading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    slow && (
      <Text variant="body" role="status">
        Loading waves
      </Text>
    )
  );
}
