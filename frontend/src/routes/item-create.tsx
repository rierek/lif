import { useRouter, useSearch, type HistoryState } from '@tanstack/react-router';
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ItemCreateForm } from '@/components/create-form/item-create-form';
import type { DataViewState } from '@/components/data-view/data-view';
import { isFiltered, tagOptions } from '@/components/find/facet-state';
import { toItemFilter } from '@/components/find/item-filter';
import { DescriptionField } from '@/components/item-edit/description-field';
import { ExtraKeysField } from '@/components/item-edit/extra-keys-field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DiscardChangesDialog } from '@/components/ui/discard-changes-dialog';
import { SideSheet } from '@/components/ui/side-sheet';
import { Stack } from '@/components/ui/stack';
import type { ItemRowFragment } from '@/graphql/writes/generated';
import { arrived } from '@/lib/arrived';
import { closeStep } from '@/lib/history';
import { fetchItemIds } from '@/lib/item-ids';
import { searchItems } from '@/lib/item-refs';
import { groupingOf, isCard, laneKeyOf } from '@/lib/board';
import { addNotice } from '@/lib/notices';
import type { NewItemStart } from '@/lib/new-item';
import { newItemStart, openForm } from '@/lib/start-new-item';
import { useItemCreate } from '@/lib/use-item-create';
import { focusList } from '@/lib/use-return-focus';
import type { useItemSheet } from '@/lib/use-item-sheet';
import { usePageStatus } from '@/lib/page-check';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import type { PageSettings } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

export type ItemCreateProps = {
  /** The side sheets of the page; the form takes their column. */
  sheet: Pick<ReturnType<typeof useItemSheet>, 'docks' | 'dock' | 'expanded' | 'setExpanded'>;
  /** The list behind the form: a new item its filters hide is told in the message region. */
  state: DataViewState;
  /** The shown view and its settings: they say whether the new item has a place in it. */
  page: PageSettings;
};

/**
 * The form of a new item in the drawer (`?new=1`, `parent=<id>` preselects its parent), at the whole width like the edit form. It holds
 * the session of the form, so what is typed stays when the sheet mounts anew (the window crosses the tablet breakpoint). After the create
 * the entry of the form becomes the entry of the new item, or of the next form ("Create another"): Back never opens a filled form again. The items page loads it with the first
 * new item.
 */
export default function ItemCreate({ sheet, state, page: { view, containers, hiddenColumns, group, lanes } }: ItemCreateProps) {
  const { docks: docked, dock, expanded, setExpanded: onExpandedChange } = sheet;
  const { parent } = useSearch({ strict: false }) as { parent?: string };
  const router = useRouter();
  const { history } = router;
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const { signedOut } = usePageStatus();
  const { rows } = useSnapshot();
  const [start, setStart] = useState(() => newItemStart(history.location.state));
  // Where the person was: the focus returns there when the form closes and no drawer takes it.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const closing = useRef(false);
  useEffect(
    () => () => {
      if (!closing.current || new URLSearchParams(history.location.search).has('item')) return;
      // Once the column has gone: until then the list is hidden and takes no focus.
      requestAnimationFrame(() => (opener?.isConnected && opener !== document.body ? opener.focus() : focusList(null)));
    },
    [history, opener]
  );
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  const load = useCallback((key: string) => setLoaded((prev) => new Set(prev).add(key)), []);

  // At the whole width while the form is there; then as it was.
  const before = useRef(expanded);
  useLayoutEffect(() => {
    if (!docked) return;
    onExpandedChange(true);
    return () => onExpandedChange(before.current);
  }, [docked]); // eslint-disable-line react-hooks/exhaustive-deps -- once per layout

  const close = () => {
    closing.current = true;
    if (closeStep(history) === 'back') history.back();
    else void router.navigate({ to: '.', search: (prev) => ({ ...prev, new: undefined, parent: undefined }), replace: true, state: true });
  };
  const openItem = (id: string) => router.navigate({ to: '.', search: (prev) => ({ ...prev, item: [id], new: undefined, parent: undefined }), replace: true, state: true });
  const created = async (made: ItemRowFragment, left: () => boolean, another: boolean) => {
    // So that the drawer opens with its title.
    await arrived(made.id);
    // Left while the item was on its way to the list: told, and no other page's history entry is touched.
    if (left() || !new URLSearchParams(history.location.search).has('new')) return addNotice(`Created “${made.title}”`);
    // The next form, under the parent of this item; its line names the item.
    if (another) {
      const { id, title, type, priority, tags, parentId } = made;
      return take({ child: start.child && !!parentId, previous: { id, title, type, priority, tags } }, parentId ?? undefined);
    }
    await openItem(made.id);
    // Told only when the list does not show it.
    const grouping = groupingOf(group, workflow);
    let hidden =
      (view === 'roadmap' && !workflow.type(made.type).roadmap) ||
      (view === 'waves' && made.parentId !== state.scope) ||
      (view === 'board' &&
        (!isCard(made, workflow, { containers, group: grouping }) ||
          hiddenColumns.includes(made.status) ||
          (lanes.length > 0 && grouping !== null && !lanes.includes(laneKeyOf(made, rows, grouping, workflow)))));
    if (!hidden && isFiltered(state)) {
      const ids = await fetchItemIds(toItemFilter(state) ?? {}).catch(() => null);
      hidden = ids !== null && !ids.includes(made.id);
    }
    if (hidden) addNotice(`Created “${made.title}”`);
  };
  const session = useItemCreate({ preset: parent, start, onCreated: created, onClose: close });
  /** A new start of the open form, with what it replaces in this history entry: Back never walks through old forms. */
  const take = (what: NewItemStart, parent?: string) =>
    session.replace(what, parent, () => {
      setStart(what);
      void router.navigate({ to: '.', search: (prev) => ({ ...prev, parent }), replace: true, state: { ...history.location.state, newItem: what } as HistoryState });
    });
  // A start with values ("add:", "New child") goes into this form.
  useEffect(() => {
    openForm.take = take;
    return () => void (openForm.take = null);
  });
  const label = start.child ? 'New child' : 'New item';
  const { error, refused } = session;
  const stored = { blockedBy: [], blockedItems: [] };

  return (
    <>
      <SideSheet
        open={!docked || dock !== null}
        docked={docked}
        dock={dock}
        expanded={expanded}
        onExpandedChange={onExpandedChange}
        onClose={session.cancel}
        onClosed={() => {}}
        title={label}
        autoFocus={false}
        fill
      >
        <Suspense fallback={null}>
          <ItemCreateForm
            round={session.round}
            another={session.another}
            onAnotherChange={session.setAnother}
            created={session.created}
            onOpenCreated={() => void openItem(session.created!.id)}
            label={label}
            values={session.values}
            parent={session.parent}
            parentError={(refused === 'parent' ? error : session.parentProblem) ?? undefined}
            tagOptions={tagOptions(rows.values())}
            onChange={session.change}
            links={{ stored, pending: session.patch, rows, refusal: session.unanswered ? null : error }}
            prefix={session.prefix}
            onPrefixChange={session.setPrefix}
            prefixError={refused === 'prefix' ? error! : undefined}
            extraKeys={<ExtraKeysField rows={session.extra.rows} onAdd={session.extra.add} onChange={session.extra.set} onRemove={session.extra.remove} onKeep={session.extra.add} busy={session.sending} />}
            description={
              <DescriptionField
                value={session.patch.body ?? ''}
                onChange={(body) => session.change({ body })}
                disabled={session.sending}
                onShown={() => {}}
                onRetry={() => {}}
                search={(query) => searchItems(rows.values(), query, '')}
                loaded={loaded}
                onLoad={load}
              />
            }
            banner={
              error && (
                <>
                  <Alert>{session.unanswered ? `${error} ${session.made ? `${session.made} with this title is in the list now.` : 'It is not in the list so far.'}` : error}</Alert>
                  {session.made && (
                    <Stack align="start">
                      <Button
                        appearance="link"
                        onClick={() => session.open(() => void openItem(session.made!))}
                      >
                        Open it
                      </Button>
                    </Stack>
                  )}
                </>
              )
            }
            bannerFocus={session.attention}
            facts={{ restored: session.restored, signedOut, connection: connection === 'live' ? null : connection, sending: session.sending, unanswered: session.unanswered, refused: error !== null }}
            onShowMessage={session.showMessage}
            edge={docked ? 'docked' : 'edge'}
            onSubmit={session.submit}
            onCreateAgain={session.create}
            onCancel={session.cancel}
          />
        </Suspense>
      </SideSheet>
      {session.asking && <DiscardChangesDialog open creates title={session.values.title.trim() || label} unanswered={session.asking === 'unanswered'} onKeep={session.keep} onDiscard={session.discard} />}
    </>
  );
}
