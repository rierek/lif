import { useEffect, useState } from 'react';
import { Text } from '@/components/ui/text';
import { useConnectionState, useStoreLoaded } from '@/lib/use-items';

/** A shorter gap is over before a person could act on it; the header says it meanwhile. */
const AFTER_MS = 10_000;

type ConnectionNoteProps = {
  /** How long the connection has to be gone before the line shows, in milliseconds; 10 s. */
  after?: number;
  /** The page shows sections, not a list (Start, Problems): the first load then says that the page fills. */
  sections?: boolean;
};

/** One line at the list or page once the server has not answered for a while. The app connects again by itself, so it offers no button. */
export function ConnectionNote({ after = AFTER_MS, sections = false }: ConnectionNoteProps) {
  const stale = useConnectionState() === 'stale';
  const loaded = useStoreLoaded();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!stale) return setLate(false);
    const timer = setTimeout(() => setLate(true), after);
    return () => clearTimeout(timer);
  }, [stale, after]);
  return (
    stale &&
    late && (
      <Text variant="body" role="status">
        No connection to lif-serve. {loaded ? 'Changes are paused until it answers.' : sections ? 'The page fills when it answers.' : 'The list appears when it answers.'}
      </Text>
    )
  );
}
