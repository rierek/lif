import { useEffect, useMemo, useState } from 'react';
import type { DataViewState } from '@/components/data-view/data-view';
import { isFiltered } from '@/components/find/facet-state';
import { FoundNothing } from '@/components/find/found-nothing';
import { ItemWaves } from '@/components/waves/item-waves';
import type { RoadmapCount } from '@/routes/roadmap-view';
import { useBreakpoint } from '@/lib/breakpoints';
import type { Found } from '@/lib/use-find';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useWaves } from '@/lib/use-waves';
import type { PageSettings } from '@/lib/view-url';

interface WavesViewProps {
  /** The data view of the page: the scope is the root of the board; search and filters make cards recede. */
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** What the page found for the search and filters. */
  found: Found['rows'];
  /** The page settings: Critical path and Redundant dependencies are the ones this view reads. */
  settings: PageSettings;
  onSettings: (next: Partial<PageSettings>) => void;
  /** The open item, whether its sheet is still held (for the focus return), and how a card opens it and the sheet closes. */
  itemId: string | null;
  held: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
  /** Called with what the board counts, for the toolbar of the page; `null` when the view leaves. */
  onCount: (count: RoadmapCount | null) => void;
  /** "New child" of a root without children, and why it is off. */
  onNewChild: (parent: string) => void;
  newChildOff: string | undefined;
}

/**
 * The Waves view of the items page: the children of the scope in the waves the server lays out, under the toolbar of the page. It
 * loads on its first use, and the canvas only where the window has room for it, so React Flow stays out of the first load.
 */
export default function WavesView({ state, onChange, found, settings, onSettings, itemId, held, onOpen, onClose, onCount, onNewChild, newChildOff }: WavesViewProps) {
  const root = state.scope;
  const { data, problem, retry } = useWaves(root);
  const phone = useBreakpoint() === 'phone';
  const filtering = isFiltered({ ...state, scope: null });
  const matched = useMemo(() => (filtering ? new Set(found.map((row) => row.id)) : null), [filtering, found]);

  // The toolbar counts the cards of the board, not what sits below them.
  const count = useMemo(() => {
    if (!data) return null;
    const cards = new Set(data.board.nodes.map((node) => node.item.id));
    return { rows: found.filter((row) => cards.has(row.id)), total: cards.size };
  }, [data, found]);
  useEffect(() => {
    onCount(count);
    return () => onCount(null);
  }, [count, onCount]);

  useReturnFocus(itemId, held);

  // Where the person came from: after "up one level" the former root is the current card.
  const [roots, setRoots] = useState<{ now: string | null; before: string | null }>({ now: root, before: null });
  if (roots.now !== root) setRoots({ now: root, before: roots.now });

  const escape = () => {
    if (state.search !== '') onChange({ ...state, search: '' });
    else if (itemId) onClose();
    else return false;
    return true;
  };

  return (
    <ItemWaves
      root={root}
      data={data}
      problem={problem}
      onRetry={retry}
      phone={phone}
      matched={matched}
      nothing={<FoundNothing state={state} total={count?.total ?? 0} onChange={(next) => onChange({ ...next, scope: root })} />}
      openId={itemId}
      from={roots.before}
      critical={settings.path}
      redundant={settings.redundant}
      onTogglePath={() => onSettings({ path: !settings.path })}
      onRoot={(id) => onChange({ ...state, scope: id })}
      onOpen={onOpen}
      onEscape={escape}
      onNewChild={onNewChild}
      newChildOff={newChildOff}
    />
  );
}
