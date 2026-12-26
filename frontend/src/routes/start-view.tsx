// The body of `/start`: what is in progress, what is blocked and why, what is ready to start, and what changed since the last
// visit. The rules are the server's (ready, blocked, progress, the status `lif start` sets); this view picks, orders and draws.
import { useNavigate } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, type FocusEvent, type KeyboardEvent } from 'react';
import { toTableView, type DataViewState } from '@/components/data-view/data-view';
import { ItemList, type ItemListEntry } from '@/components/item/item-list';
import { StartSection } from '@/components/start/start-section';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Section } from '@/components/ui/section';
import { SectionGrid } from '@/components/ui/section-grid';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { blockedEntries } from '@/lib/blocked-causes';
import { useBreakpoint } from '@/lib/breakpoints';
import { shareChecked } from '@/lib/bulk-selection';
import { itemActions, type ItemActionVerbs } from '@/lib/interaction-core';
import type { Row } from '@/lib/live-store';
import { parentAction, type MoveVerbs } from '@/lib/move-actions';
import { sortItems } from '@/lib/order';
import { arrowKey, useSingleKeys } from '@/lib/single-keys';
import { useProgress } from '@/lib/progress';
import { useRowActions } from '@/lib/row-actions';
import { useBlockers } from '@/lib/use-blockers';
import { MOST, useShownChanges } from '@/lib/use-changed';
import type { Found } from '@/lib/use-find';
import { useVisit } from '@/lib/use-visit';
import { changesSince, newestFirst, type Change } from '@/lib/visit';
import { useConnectionState, useSnapshot, useStoreLoaded } from '@/lib/use-items';
import { useOrderConfig } from '@/lib/use-order-config';
import { startRowKey, useReturnFocus } from '@/lib/use-return-focus';
import { searchToView, viewToSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import { formatStamp } from '@/components/item-detail/item-detail-model';

/** Rows a section shows before its foot; containers in progress come below the work. */
const LIMIT = 5;
const CONTAINERS = 3;

interface StartViewProps {
  /** What the server finds for `ready`, in the order of `lif next`. */
  found: Found;
  /** The open item, and how a row opens it and the sheet closes. */
  itemId: string | null;
  held: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
  onNewItem: () => void;
  /** "Show only items in …" of a row menu: the list of Items. */
  onScope: (id: string) => void;
  /** What the menu of a row asks of the page. */
  verbs: Pick<ItemActionVerbs, 'copy' | 'edit' | 'roadmap' | 'waves' | 'complete' | 'scrap' | 'remove' | 'archive' | 'create' | 'itemOff'> & Pick<MoveVerbs, 'moveToParent'>;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Words, not glyphs: a boxed glyph beside the row menu reads as a button, and the old status would be lost.
const chipOf = (change: Change) => (change.kind === 'status' ? `was ${change.was}` : change.kind);

export default function StartView({ found, itemId, held, onOpen, onClose, onNewItem, onScope, verbs }: StartViewProps) {
  const { rows: all } = useSnapshot();
  const loaded = useStoreLoaded();
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const stale = connection === 'stale';
  const phone = useBreakpoint() === 'phone';
  const singleKeys = useSingleKeys();
  const navigate = useNavigate();
  const config = useOrderConfig();
  const figures = useProgress();
  const ready = loaded && workflow.ready;
  const finished = useMemo(() => (workflow.ready ? workflow.statuses.filter((s) => s.archive).map((s) => s.name) : undefined), [workflow]);
  const blockers = useBlockers(finished);
  const rowActions = useRowActions(all, verbs, onScope, connection);
  // "Move to parent…" without the submenu "Move": Start does not show the hand order.
  const actions = (row: Row) => itemActions(row.id, { ...rowActions(row), move: [parentAction(row.id, row, workflow.types, verbs.moveToParent)] });
  useReturnFocus(itemId, held);
  // No row is checked here: keys and palette act on the focused row or the open item.
  useEffect(() => shareChecked([]), []);

  const started = workflow.statuses.find((s) => s.started)?.name;
  const { work, containers } = useMemo(() => {
    const parents = new Set([...all.values()].map((row) => row.parentId));
    const rows = sortItems(
      [...all.values()].filter((row) => row.status === started),
      'default',
      false,
      config
    );
    const holds = (row: Row) => parents.has(row.id) || (figures?.get(row.id)?.total ?? 0) > 0;
    return { work: rows.filter((row) => !holds(row)), containers: rows.filter(holds) };
  }, [all, started, config, figures]);
  const blocked = useMemo(() => (blockers.items ? blockedEntries(blockers.items, all) : undefined), [blockers.items, all]);

  /** The list of Items with this on top of the plain list. */
  const showList = (change: Partial<DataViewState>) => {
    const plain = searchToView({}, phone);
    void navigate({ to: '/items', search: viewToSearch({ ...plain, ...change, hidden: toTableView(plain).hidden }, phone, {}) });
  };

  const root = useRef<HTMLDivElement>(null);
  // Where the focus was last: when live updates take that row away, the next one of its section takes the focus.
  const last = useRef<{ row: HTMLElement; section: Element; at: number } | null>(null);
  useEffect(() => {
    const forget = () => (last.current = null);
    window.addEventListener('pointerdown', forget, true);
    return () => window.removeEventListener('pointerdown', forget, true);
  }, []);
  useLayoutEffect(() => {
    const was = last.current;
    if (!was || was.row.isConnected || document.activeElement !== document.body) return;
    const rows = was.section.isConnected ? was.section.querySelectorAll<HTMLElement>('[role="row"]') : [];
    const next = rows[was.at] ?? rows[was.at - 1] ?? root.current?.querySelector<HTMLElement>('[role="row"]');
    if (next) return next.focus();
    const title = document.querySelector<HTMLElement>('main h1');
    if (title) title.tabIndex = -1;
    title?.focus();
  });

  const onFocus = (event: FocusEvent) => {
    const row = event.target.closest<HTMLElement>('[role="row"]');
    const section = row?.closest('[data-start-section]');
    if (row && section) last.current = { row, section, at: [...section.querySelectorAll('[role="row"]')].indexOf(row) };
  };
  // A row opens: which one, so that the focus comes back to it.
  const open = (id: string) => {
    if (root.current) root.current.dataset.opened = startRowKey(document.activeElement?.closest('[role="row"]')) ?? '';
    onOpen(id);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const row = event.target as HTMLElement;
    if (row.getAttribute('role') !== 'row' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') {
      if (itemId) onClose();
      return;
    }
    const rows = [...root.current!.querySelectorAll<HTMLElement>('[role="row"]')];
    const at = rows.indexOf(row);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[arrowKey(event)];
    if (to === undefined) return;
    event.preventDefault();
    rows[to]?.focus();
  };

  const list = (label: string, entries: readonly ItemListEntry[], tabStop: string | undefined) => (
    <ItemList label={label} entries={entries} current={itemId} wrap stale={stale} tabStop={tabStop ?? ''} onOpen={open} />
  );
  const entry = (row: Row, more?: Partial<ItemListEntry>): ItemListEntry => ({ row, actions: actions(row), ...more });

  const working = work.length + containers.length;
  const inProgress = (
    <StartSection
      title="In progress"
      loadingWhat="the items in progress"
      total={ready ? working : undefined}
      keys={[...work.slice(0, LIMIT), ...containers.slice(0, CONTAINERS)].map((row) => row.id)}
      loading={!ready}
      empty={working === 0 ? 'Nothing is in progress.' : undefined}
      foot={work.length > LIMIT || containers.length > CONTAINERS ? { label: `Show all ${working} in the list`, onClick: () => showList({ facets: { status: { include: [started!], exclude: [] } } }) } : undefined}
    >
      {(tabStop) => (
        <>
          {work.length > 0 && list('In progress', work.slice(0, LIMIT).map((row) => entry(row)), tabStop)}
          {containers.length > 0 && (
            <Section title="Containers">
              {list(
                'Containers in progress',
                containers.slice(0, CONTAINERS).map((row) => entry(row, { progress: figures?.get(row.id) ?? null })),
                tabStop
              )}
            </Section>
          )}
        </>
      )}
    </StartSection>
  );

  const causes: ItemListEntry[] = (blocked ?? []).slice(0, LIMIT).map(({ id, blockers: [first, ...others], below }) => {
    const title = (of: string) => all.get(of)?.title ?? of;
    return entry(all.get(id)!, { cause: { id: first!, title: title(first!), status: all.get(first!)?.status, more: others.map(title), below } });
  });
  const blockedSection = (
    <StartSection
      title="Blocked"
      loadingWhat="the blocked items"
      total={ready ? blocked?.length : undefined}
      keys={causes.flatMap(({ row }) => [row.id, `cause:${row.id}`])}
      loading={!ready || !blocked}
      error={blockers.error && 'The blocked items could not be loaded.'}
      onRetry={blockers.retry}
      empty={blocked?.length === 0 ? 'Nothing is blocked.' : undefined}
      // The list also holds the items that wait through an ancestor, so the foot names no number.
      foot={(blockers.items?.length ?? 0) > causes.length ? { label: 'Show all blocked items in the list', onClick: () => showList({ facets: { blocked: { include: ['Yes'], exclude: [] }, status: { include: [], exclude: finished! } } }) } : undefined}
    >
      {(tabStop) => causes.length > 0 && list('Blocked', causes, tabStop)}
    </StartSection>
  );

  // Items and Start share one ID set: until the server has answered for `ready`, it holds what the list asked before.
  // A refused question leaves the old set behind, too.
  const answered = found.ids !== undefined && !found.pending && !found.error;
  const readyRows = answered ? found.rows : [];
  const chips = (row: Row, at: number) => [
    ...(at === 0 ? ['next'] : []),
    ...(row.priority && row.priority !== workflow.defaults.priority ? [row.priority] : [])
  ];
  // The number of the Blocked heading: one page, one count.
  const waiting = blocked?.length;
  const readySection = (
    <StartSection
      title="Ready to start"
      loadingWhat="the ready items"
      total={ready && answered ? readyRows.length : undefined}
      keys={readyRows.slice(0, LIMIT).map((row) => row.id)}
      loading={!ready || !answered}
      error={found.error && 'The ready items could not be loaded.'}
      onRetry={found.retry}
      empty={readyRows.length === 0 ? `Nothing is ready to start.${waiting ? ` ${count(waiting, 'item is', 'items are')} blocked.` : ''}` : undefined}
      foot={readyRows.length > LIMIT ? { label: `Show all ${readyRows.length} in the list`, onClick: () => showList({ ready: true }) } : undefined}
    >
      {(tabStop) => readyRows.length > 0 && list('Ready to start', readyRows.slice(0, LIMIT).map((row, at) => entry(row, { chips: chips(row, at) })), tabStop)}
    </StartSection>
  );

  const { base, first, newcomer } = useVisit(all, loaded);
  const since = useMemo(() => {
    if (base === undefined) return undefined;
    const rows = [...all.values()];
    if (base) return changesSince(base.rows, rows);
    // The first visit of this browser: the latest changes, without saying what happened.
    // All of them: the section cuts to what it shows, so rows it holds still stay when newer ones come.
    return { changed: rows.sort(newestFirst).map((row) => ({ row, change: undefined })), gone: 0 };
  }, [base, all]);
  const byId = useMemo(() => new Map(since?.changed.map((entry) => [entry.row.id, entry.change])), [since]);
  const changes = useShownChanges([...byId.keys()]);
  const summary = () => {
    const of = (kind: Change['kind']) => since!.changed.filter((entry) => entry.change?.kind === kind).length;
    return [
      [of('new'), 'new'],
      [of('status'), 'with another status'],
      [of('edited'), 'edited'],
      [since!.gone, 'archived or deleted']
    ]
      .flatMap(([n, what]) => (n ? [`${n} ${what}`] : []))
      .join(', ');
  };
  const rest = base ? byId.size - changes.shown.length : 0;
  const changedSection = (
    <StartSection
      title={base === null || (base === undefined && newcomer) ? 'Latest changes' : base ? `Changed since ${formatStamp(new Date(base.at).toISOString())}` : 'Changed'}
      loadingWhat="the changes"
      total={base ? byId.size : undefined}
      keys={changes.shown}
      loading={!ready || since === undefined}
      note={first && base === null ? 'This browser has not shown Start before. The next visit lists what changed since now.' : base && since ? summary() || undefined : undefined}
      empty={base && since && byId.size === 0 && since.gone === 0 ? 'Nothing changed since your last visit.' : undefined}
      foot={
        rest > 0 && !changes.open
          ? {
              label: `Show ${Math.min(rest, MOST - changes.shown.length)} more`,
              // The button leaves: the focus goes to the first of the rows it opened.
              onClick: (section) => {
                // Not always `SHOWN`: a held section can show fewer.
                const before = changes.shown.length;
                changes.showAll();
                requestAnimationFrame(() => section.querySelectorAll<HTMLElement>('[role="row"]')[before]?.focus());
              }
            }
          : base && changes.over
            ? { text: changes.over, label: 'Show the list, last changed first', onClick: () => showList({ sort: [{ id: 'updated', desc: true }] }) }
            : undefined
      }
      onHold={changes.hold}
    >
      {(tabStop) =>
        changes.shown.length > 0 &&
        list(
          'Changed',
          changes.shown.map((id) => {
            const change = byId.get(id);
            return entry(all.get(id)!, { chips: change && [chipOf(change)] });
          }),
          tabStop
        )
      }
    </StartSection>
  );

  const empty = loaded && all.size === 0;
  const done = ready && !empty && [...all.values()].every((row) => workflow.status(row.status).archive);
  if (empty)
    return (
      <EmptyState
        title="No items yet"
        message="Items you create show here."
        // While nothing can be written there is no way out to offer.
        actions={
          connection === 'live' && (
            <>
              <Button appearance="primary" icon={Plus} onClick={onNewItem}>
                New item
              </Button>
              {!phone && singleKeys && <Text variant="meta">or press n</Text>}
            </>
          )
        }
      />
    );

  return (
    <Stack gap={4}>
      {done && <EmptyState title="Everything is done" message={`All ${count(all.size, 'item is', 'items are')} finished.`} />}
      <SectionGrid ref={root} data-start-view="" onKeyDown={onKeyDown} onFocus={onFocus}>
        {!done && inProgress}
        {!done && blockedSection}
        {!done && readySection}
        {changedSection}
      </SectionGrid>
    </Stack>
  );
}
