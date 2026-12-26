import { CornerLeftUp, CornerUpRight } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import type { Row } from '@/lib/live-store';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { DetailGrid } from '@/components/ui/detail-grid';
import { Disclosure } from '@/components/ui/disclosure';
import { List } from '@/components/ui/list';
import { LoadingNote } from '@/components/ui/loading-note';
import { Section } from '@/components/ui/section';
import { Text } from '@/components/ui/text';
import { Timestamp } from '@/components/ui/timestamp';
import { useWorkflow } from '@/lib/workflow';
import { ConflictError } from '@/lib/mutate';
import { DISABLED_TEXT, itemWriter, useItemWrite } from '@/lib/use-item-write';
import type { ItemAction } from '@/lib/interaction-core';
import { orderConfig, siblingPlaces, type Place } from '@/lib/order';
import { ItemList } from '@/components/item/item-list';
import { blockers, children as childRows, extraEntries, relations } from './item-detail-model';
import { GatedMarkdown } from './gated-markdown';
import type { ItemDetail } from './use-item-detail';
import { ItemLink, type ItemNav } from './item-link';
import { setTaskError, useTaskError } from './task-error';
import { TaskNote } from './task-note';
import { toggleTask } from './task-toggle';
import { ARCHIVED_REASON } from '@/lib/interaction-core';

// The whole description opens in a dialog that stays out of the first load.
const DescriptionModal = lazyPart(() => import('./description-modal').then((m) => m.DescriptionModal));

/** The label of a link the other item lists, so a person knows where to change it. */
const OTHER_SIDE = { label: 'on the other item', icon: CornerUpRight };
const FROM_PARENT = { label: 'from a parent', icon: CornerLeftUp };

const CHANGED = 'The description changed meanwhile; it now shows the current text.';
/** A line of a task list: where a body has none, there are no boxes to explain. */
const TASK_LINE = /^[ \t>]*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\]/m;

/** A ticked box as it shows until the item is read again: the body it was ticked on (`on`, its etag) and, once written, the new etag. */
type Ticked = { on: string; body: string; etag?: string };

/** The task boxes of the read view: the body to show, the click on a box and what to say under the text. A tick is one write. */
function useTaskBoxes(id: string, title: string | undefined, item: { body: string; etag: string; archived: boolean } | undefined, refetch: () => void) {
  const write = useItemWrite(id);
  const [ticked, setTicked] = useState<Ticked>();
  const error = useTaskError(id);
  const mine = item && ticked?.on === item.etag ? ticked : undefined;
  const body = write.pending.body ?? mine?.body ?? item?.body ?? '';
  const running = write.view.state === 'saving' || (mine !== undefined && mine.etag === undefined);
  // The shown body is not the newest version of the file. Not asked while a write runs: a box that goes off loses the focus.
  const older = !running && (mine?.etag ?? item?.etag) !== itemWriter.version(id);
  // The place of the item beats any state of the connection: its boxes stay off until it is unarchived.
  const off = item?.archived ? 'archived' : write.disabledReason;

  const toggle = (from: number) => {
    if (running || !item) return;
    const tick = { on: item.etag, body: toggleTask(body, from) };
    setTaskError(id);
    setTicked(tick);
    write.edit({ body: tick.body });
    write.save({ dropOnFailure: true }).then(
      (etag) => setTicked(etag ? { ...tick, etag } : undefined),
      (failure: Error) => {
        setTicked(undefined);
        const conflict = failure instanceof ConflictError;
        setTaskError(id, { message: conflict ? CHANGED : failure.message, from: mine?.etag ?? item.etag, body: conflict ? undefined : body }, title);
        refetch();
      }
    );
  };

  return {
    body,
    onToggle: off || older ? undefined : toggle,
    error,
    off: off && TASK_LINE.test(body) ? `Task boxes are off. ${off === 'archived' ? ARCHIVED_REASON : DISABLED_TEXT[off]}` : undefined
  };
}

type ItemContentProps = {
  /** The open item. The host mounts the content anew for another item (`key={id}`), so no state of one item leaks into the next. */
  id: string;
  /** Where a related item opens. */
  nav: ItemNav;
  /** What the host's `useItemDetail` of the item knows: the host asks, so the edit form reads the same answer. */
  detail: ItemDetail;
  /** The item menu of a child row; `place` is its place among the siblings of its status. A child of an archived item has none. */
  childMenu?: (row: Row, place: Place | undefined) => readonly ItemAction[];
};

/**
 * The whole item, read only but for the task boxes of the description; the host gives the navigation and shows the title in its own
 * header. One column in reading order (also the DOM and Tab order): properties, children, dependencies, description, attachments, file.
 * From a wide container the properties and the file move to the side column (DetailGrid).
 */
export function ItemContent({ id, nav, detail, childMenu }: ItemContentProps) {
  const workflow = useWorkflow();
  const { rows, data, error, item, row, chain, loaded, load } = detail;
  const missing = data?.item === null; // a request that failed as a whole answers no `data` at all

  const config = useMemo(() => orderConfig(workflow), [workflow]);
  // An archived item's children are mostly archived too, so in no list: they come from the answer about it.
  const own = useMemo(() => childRows(rows, id, config), [rows, id, config]);
  const places = useMemo(() => siblingPlaces(own), [own]);
  // An archived item's children are mostly archived too, so in no list: they come from the answer about it, and have no menu.
  const kids = item?.archived
    ? relations(item.children, [], rows).map((row) => ({ row, actions: undefined }))
    : own.map((row) => ({ row, actions: childMenu?.(row, places.get(row.id)) }));
  const extra = useMemo(() => (item ? extraEntries(item.extra) : []), [item]);
  const parent = chain.at(-1);
  // A parent the list does not hold (archived) keeps its title, from the answer about this item.
  const parentTitle = parent?.row?.title ?? (item?.parent && item.parent.id === parent?.id ? item.parent.title : undefined);
  const implicit = item?.implicitStatus ? rows.get(item.implicitStatusFrom ?? '') : undefined;

  // Blocked by: the links of the item, then the active blockers it inherits from an ancestor.
  const blockedBy = item
    ? [
        ...relations(item.blockedBy, row?.blockedByIds ?? [], rows).map((r) => ({ row: r, chips: r.here ? undefined : [OTHER_SIDE] })),
        ...blockers(item.activeBlockers, item.blockedBy, rows)
          .filter((b) => b.fromParent)
          .map((b) => ({ row: b, chips: [FROM_PARENT] }))
      ]
    : [];
  const blocking = item ? relations(item.blockedItems, row?.blockingIds ?? [], rows).map((r) => ({ row: r, chips: r.here ? undefined : [OTHER_SIDE] })) : [];
  // IDs of the description that are items open like the rows above.
  const itemLinks = { rows, selfId: id, nav };
  const tasks = useTaskBoxes(id, row?.title ?? item?.title, item, detail.refetch);
  // The dialog returns the focus to its button.
  const [reading, setReading] = useState(false);
  const readAll = useRef<HTMLButtonElement>(null);

  return (
    <DetailGrid
      data-testid="details"
      side={
        (item?.implicitStatus || (row?.parentId && parent) || extra.length > 0) && (
          <Section title="Properties">
            <DescriptionList>
              {item?.implicitStatus && (
                <DescriptionItem label="Inherited" testId="implicit-status">
                  {item.implicitStatus} from {implicit?.title ?? (item.implicitStatusFrom === parent?.id ? parentTitle : undefined) ?? item.implicitStatusFrom}
                </DescriptionItem>
              )}
              {row?.parentId && parent && (
                <DescriptionItem label="Parent" testId="parent">
                  {chain.length > 1 && (
                    <Breadcrumb
                      label="Ancestors"
                      nowrap
                      items={chain.slice(0, -1).map((a) => ({ id: a.id, label: a.row?.title ?? a.id, href: nav.href(a.id), onSelect: () => nav.open(a.id) }))}
                    />
                  )}
                  {parentTitle !== undefined ? (
                    <ItemLink nav={nav} id={parent.id} title={parentTitle}>
                      {parentTitle}
                    </ItemLink>
                  ) : (
                    <Text variant="id">{parent.id}</Text>
                  )}
                </DescriptionItem>
              )}
              {extra.map(({ key, value }) => (
                <DescriptionItem key={key} label={key} testId="extra">
                  <Disclosure>{value}</Disclosure>
                </DescriptionItem>
              ))}
            </DescriptionList>
          </Section>
        )
      }
      main={[
        error && (
          <Alert
            key="error"
            appearance="banner"
            actions={
              <Button appearance="outline" onClick={detail.refetch}>
                Try again
              </Button>
            }
          >
            The item could not be loaded: {error.message}
          </Alert>
        ),
        missing && <Alert key="missing">This item does not exist.</Alert>,
        !data && !error && (
          <LoadingNote key="loading" what="the item" />
        ),
        kids.length > 0 && (
          <Section key="children" title="Children" count={kids.length}>
            <ItemList label="Children" of={id} entries={kids} href={nav.href} onOpen={nav.open} />
          </Section>
        ),
        // Always there, so its place never moves; an empty group says so in one muted line.
        item && (
          <Section key="dependencies" title="Dependencies">
            <Section title="Blocked by" level="group">
              {blockedBy.length > 0 ? (
                <ItemList label="Blocked by" entries={blockedBy} href={nav.href} onOpen={nav.open} />
              ) : (
                <Text variant="description" data-testid="no-relations">
                  Not blocked by anything
                </Text>
              )}
            </Section>
            <Section title="Blocking" level="group">
              {blocking.length > 0 ? (
                <ItemList label="Blocking" entries={blocking} href={nav.href} onOpen={nav.open} />
              ) : (
                <Text variant="description" data-testid="no-relations">
                  Not blocking anything
                </Text>
              )}
            </Section>
          </Section>
        ),
        // Always there, like Dependencies: an empty description says so, it does not hide.
        item && (
          <Section key="description" title="Description">
            {item.body.trim() === '' ? (
              <Text variant="description" data-testid="no-description">
                None
              </Text>
            ) : (
              <>
                <Disclosure form="preview" openLabel="Read full description" onOpen={() => setReading(true)} openRef={readAll}>
                  <GatedMarkdown source={tasks.body} loaded={loaded} onLoad={load} itemLinks={itemLinks} onTaskToggle={tasks.onToggle} />
                </Disclosure>
                <TaskNote error={tasks.error} off={tasks.off} ground="bg-drawer" />
                {reading && (
                  <Suspense fallback={null}>
                    <DescriptionModal
                      title={row?.title ?? item.title}
                      source={tasks.body}
                      loaded={loaded}
                      onLoad={load}
                      itemLinks={itemLinks}
                      onTaskToggle={tasks.onToggle}
                      note={<TaskNote error={tasks.error} off={tasks.off} ground="bg-modal" />}
                      onClose={() => setReading(false)}
                      returnTo={readAll}
                    />
                  </Suspense>
                )}
              </>
            )}
          </Section>
        ),
        item && item.attachments.length > 0 && (
          <Section key="attachments" title="Attachments">
            <List>{item.attachments}</List>
          </Section>
        )
      ]}
      foot={
        item && (
          <Section title="File">
            <Text variant="meta" data-testid="file-times">
              Created {row?.createdAt && <Timestamp value={row.createdAt} />} · Updated {row?.updatedAt && <Timestamp value={row.updatedAt} />}
              {row?.order && <> · Order <Text variant="code">{row.order}</Text></>}
            </Text>
            <Text variant="code" tone="dim" breakAnywhere data-testid="path">
              {item.path}
            </Text>
          </Section>
        )
      }
    />
  );
}
