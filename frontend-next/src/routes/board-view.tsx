import { useEffect, useMemo } from 'react';
import { ItemBoard } from '@/components/board/item-board';
import type { DataViewState } from '@/components/data-view/data-view';
import { FoundNothing } from '@/components/find/found-nothing';
import type { RoadmapCount } from '@/routes/roadmap-view';
import { buildBoard } from '@/lib/board';
import { useBreakpoint } from '@/lib/breakpoints';
import { itemActions, type ItemActionVerbs } from '@/lib/interaction-core';
import type { Row } from '@/lib/live-store';
import { openParentIds, scopableIds } from '@/lib/scope';
import type { Found } from '@/lib/use-find';
import { useConnectionState, useSnapshot, useStoreLoaded } from '@/lib/use-items';
import { useReturnFocus } from '@/lib/use-return-focus';
import type { PageSettings } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

interface BoardViewProps {
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** What the page found for the search and filters. */
  found: Found['rows'];
  /** The page settings: the hidden columns and "Show containers" are the ones this view reads. */
  settings: PageSettings;
  onSettings: (next: Partial<PageSettings>) => void;
  /** The open item, whether its sheet is still held (for the focus return), and how a card opens it and the sheet closes. */
  itemId: string | null;
  held: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
  /** Called with the cards the board counts, for the toolbar of the page; `null` when the view leaves. */
  onCount: (count: RoadmapCount | null) => void;
  /** "Show all in the list" of a capped column: the List with this status, newest first. */
  onShowAll: (status: string) => void;
  onNewItem: () => void;
  /** What the menu of a card asks of the page. */
  verbs: Pick<ItemActionVerbs, 'copy' | 'edit' | 'waves' | 'complete' | 'scrap' | 'remove' | 'create'>;
}

/** The Board view of the items page: one column per status, under the toolbar of the page. It loads on its first use. */
export default function BoardView({ state, onChange, found, settings, onSettings, itemId, held, onOpen, onClose, onCount, onShowAll, onNewItem, verbs }: BoardViewProps) {
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const loaded = useStoreLoaded();
  const connection = useConnectionState();
  const phone = useBreakpoint() === 'phone';
  const { containers, hiddenColumns } = settings;
  // The settings are read from the address anew on each render: their text says whether they changed.
  const hiddenKey = hiddenColumns.join('\n');
  const board = useMemo(() => buildBoard(all, found, workflow, { containers, hiddenColumns }), [all, found, workflow, containers, hiddenKey]);

  // The toolbar counts cards: the found ones of all cards there.
  const count = useMemo(() => ({ rows: board.rows, total: board.total }), [board]);
  useEffect(() => {
    onCount(count);
    return () => onCount(null);
  }, [count, onCount]);

  useReturnFocus(itemId, held);

  const scopable = useMemo(() => scopableIds(all.values()), [all]);
  const openParents = useMemo(() => openParentIds(all.values(), workflow), [all, workflow]);
  const menu = (row: Row) =>
    itemActions(row.id, {
      ...verbs,
      open: onOpen,
      childless: !openParents.has(row.id),
      scope: scopable.has(row.id) ? (id) => onChange({ ...state, scope: id }) : undefined,
      waves: scopable.has(row.id) ? verbs.waves : undefined,
      archived: workflow.status(row.status).archive,
      create: workflow.type(row.type).childTypes?.length === 0 ? undefined : verbs.create,
      connection
    });

  const escape = () => {
    if (state.search !== '') onChange({ ...state, search: '' });
    else if (itemId) onClose();
    else return false;
    return true;
  };

  return (
    <ItemBoard
      phone={phone}
      loading={!workflow.ready || !loaded}
      items={all.size}
      total={board.cards}
      found={board.rows.length + board.hidden}
      hidden={board.hidden}
      onShowHidden={() => onSettings({ hiddenColumns: [] })}
      containerTypes={workflow.types.filter((type) => type.emphasis).map((type) => type.name)}
      nothing={<FoundNothing state={state} total={board.total} onChange={onChange} />}
      onNewItem={connection === 'live' ? onNewItem : undefined}
      onShowContainers={() => onSettings({ containers: true })}
      columns={board.columns}
      lanes={board.lanes}
      parentOf={(row) => (row.parentId ? all.get(row.parentId)?.title : undefined)}
      menu={menu}
      openId={itemId}
      onOpen={onOpen}
      onShowAll={onShowAll}
      onEscape={escape}
    />
  );
}
