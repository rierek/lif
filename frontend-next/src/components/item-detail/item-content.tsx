import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from 'urql';
import { ItemBodyDocument } from '@/graphql/writes/generated';
import { useBlocked, useBlockedSettled } from '@/lib/blocked';
import type { Row } from '@/lib/live-store';
import { useItem, useSnapshot } from '@/lib/use-items';
import { Alert } from '@/components/ui/alert';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { DetailGrid } from '@/components/ui/detail-grid';
import { Disclosure } from '@/components/ui/disclosure';
import { List } from '@/components/ui/list';
import { Section } from '@/components/ui/section';
import { Text } from '@/components/ui/text';
import { Timestamp } from '@/components/ui/timestamp';
import { useWorkflow } from '@/lib/workflow';
import type { OrderConfig } from '@/lib/order';
import { BlockedGlyph } from '@/components/item/blocked-glyph';
import { ItemList } from '@/components/item/item-list';
import { StatusLabel } from '@/components/item/status-label';
import { ancestors, blockers, children as childRows, extraEntries, linkedTo, relations } from './item-detail-model';
import { GatedMarkdown } from './gated-markdown';
import { ItemLink, type ItemNav } from './item-link';
import { ItemMeta } from './item-meta';

// The whole description opens in a dialog that stays out of the first load.
const DescriptionModal = lazy(() => import('./description-modal').then((m) => ({ default: m.DescriptionModal })));

/** The label of a link the other item lists, so a person knows where to change it. */
const OTHER_SIDE = 'on the other item';

type ItemContentProps = {
  /** The open item. The host mounts the content anew for another item (`key={id}`), so no state of one item leaks into the next. */
  id: string;
  /** Where a related item opens and what scoping the list means. */
  nav: ItemNav;
};

/**
 * The whole item, read only; the host gives the navigation and shows the title in its own header. One column in reading order (also the
 * DOM and Tab order): properties, children, dependencies, description, attachments, file. From a wide container the properties and the
 * file move to the side column (DetailGrid).
 */
export function ItemContent({ id, nav }: ItemContentProps) {
  const stored = useItem(id);
  const { rows } = useSnapshot();
  const workflow = useWorkflow();
  const blocked = useBlocked(id);
  // The first query goes at once, so the drawer also fills without a live connection. Only the refetch below waits for the snapshot and the
  // first blocked answer: both change the key, and a refetch before them would ask twice.
  const ready = useBlockedSettled();
  // The body and the other single-item fields are not row fields: one query with the open item, again when it changes.
  const [{ data, error }, refetch] = useQuery({
    query: ItemBodyDocument,
    variables: { id },
    requestPolicy: 'network-only'
  });
  const item = data?.item ?? undefined;
  const missing = data !== undefined && data.item === null;
  // The store holds no archived item; its row fields come with the answer.
  const row: Row | undefined = stored ?? item;

  const chain = useMemo(() => ancestors(rows, id, row?.parentId), [rows, id, row?.parentId]);
  const linked = useMemo(() => linkedTo(rows, id), [rows, id]);
  // What the answer depends on besides the item's own etag: the server's blocked state, links that point here, the status and links of
  // every ancestor (a blocker of an ancestor blocks this item; a finished one is inherited) and the status of each blocker the answer names.
  const outer = `${blocked}|${linked}|${chain.map((a) => `${a.id}:${a.row?.status}:${a.row?.blockedByIds}:${a.row?.blockingIds}`).join(';')}`;
  const active = item ? item.activeBlockers.map((b) => `${b.id}:${rows.get(b.id)?.status}`).join(';') : null;
  const asked = useRef<{ outer: string; active: string | null } | null>(null);
  useEffect(() => {
    if (!ready) return;
    const last = asked.current;
    const stale = item !== undefined && stored !== undefined && stored.etag !== item.etag;
    if (!last && !stale) {
      asked.current = { outer, active }; // the query that started with the first render
      return;
    }
    // The first answer brings the blockers and, for an archived item, its parent and so the ancestors: that is no change.
    const first = last?.active === null && active !== null;
    if (first && !stale) {
      asked.current = { outer, active };
      return;
    }
    if (last && last.outer === outer && last.active === active && !stale) return;
    asked.current = { outer, active };
    refetch({ requestPolicy: 'network-only' });
  }, [ready, stored?.etag, item?.etag, outer, active]); // eslint-disable-line react-hooks/exhaustive-deps

  const config = useMemo<OrderConfig>(
    () => ({
      statuses: workflow.statuses.map((e) => e.name),
      priorities: workflow.priorities.map((e) => e.name),
      types: workflow.types.map((e) => e.name),
      defaultPriority: workflow.defaults.priority
    }),
    [workflow]
  );
  const kids = useMemo(() => childRows(rows, id, config), [rows, id, config]);
  const extra = useMemo(() => (item ? extraEntries(item.extra) : []), [item]);
  const parent = chain.at(-1);
  const implicit = item?.implicitStatus ? rows.get(item.implicitStatusFrom ?? '') : undefined;

  // Blocked by: the links of the item, then the active blockers it inherits from an ancestor.
  const blockedBy = item
    ? [
        ...relations(item.blockedBy, row?.blockedByIds ?? [], rows).map((r) => ({ row: r, chips: r.here ? undefined : [OTHER_SIDE] })),
        ...blockers(item.activeBlockers, item.blockedBy, rows)
          .filter((b) => b.fromParent)
          .map((b) => ({ row: b, chips: ['from a parent'] }))
      ]
    : [];
  const blocking = item ? relations(item.blockedItems, row?.blockingIds ?? [], rows).map((r) => ({ row: r, chips: r.here ? undefined : [OTHER_SIDE] })) : [];
  // The embeds a person loaded, shared by the preview and the dialog; the dialog returns the focus to its button.
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  const load = useCallback((key: string) => setLoaded((prev) => new Set(prev).add(key)), []);
  const [reading, setReading] = useState(false);
  const readAll = useRef<HTMLButtonElement>(null);

  return (
    <DetailGrid
      data-testid="details"
      lead={!stored && item && <ItemMeta key="header" id={id} row={row} title={item.title} />}
      side={
        (row || extra.length > 0) && (
          <Section title="Properties">
            <DescriptionList>
              {row && (
                <DescriptionItem label="Status">
                  <StatusLabel status={row.status} size="large" /> <BlockedGlyph id={id} />
                </DescriptionItem>
              )}
              {item?.implicitStatus && (
                <DescriptionItem label="Inherited" testId="implicit-status">
                  {item.implicitStatus} from {implicit?.title ?? item.implicitStatusFrom}
                </DescriptionItem>
              )}
              {row?.parentId && parent && (
                <DescriptionItem label="Parent" testId="parent">
                  {chain.length > 1 && (
                    <Breadcrumb
                      label="Ancestors"
                      items={chain.slice(0, -1).map((a) => (a.row ? { id: a.id, label: a.row.title, onSelect: () => nav.scope(a.id) } : { id: a.id, label: a.id }))}
                    />
                  )}
                  {parent.row ? (
                    <ItemLink nav={nav} id={parent.id} title={parent.row.title}>
                      {parent.row.title}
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
        error && <Alert key="error">The item could not be loaded: {error.message}</Alert>,
        missing && <Alert key="missing">This item does not exist.</Alert>,
        !data && !error && (
          <Text key="loading" variant="body" role="status">
            Loading
          </Text>
        ),
        kids.length > 0 && (
          <Section key="children" title="Children" count={kids.length}>
            <ItemList label="Children" entries={kids.map((kid) => ({ row: kid }))} href={nav.href} onOpen={nav.open} />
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
                  <GatedMarkdown source={item.body} loaded={loaded} onLoad={load} />
                </Disclosure>
                {reading && (
                  <Suspense fallback={null}>
                    <DescriptionModal title={row?.title ?? item.title} source={item.body} loaded={loaded} onLoad={load} onClose={() => setReading(false)} returnTo={readAll} />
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
            <DescriptionList size="small">
              <DescriptionItem label="Created">{row?.createdAt ? <Timestamp value={row.createdAt} /> : null}</DescriptionItem>
              <DescriptionItem label="Updated">{row?.updatedAt ? <Timestamp value={row.updatedAt} /> : null}</DescriptionItem>
              <DescriptionItem label="Etag" testId="etag" mono>
                {item.etag}
              </DescriptionItem>
              <DescriptionItem label="Order" testId="order" mono>
                {row?.order}
              </DescriptionItem>
              <DescriptionItem label="Path" testId="path" mono>
                {item.path}
              </DescriptionItem>
            </DescriptionList>
          </Section>
        )
      }
    />
  );
}
