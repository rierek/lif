import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from 'urql';
import { ItemBodyDocument } from '@/graphql/generated';
import { useBlocked, useBlockedSettled } from '@/lib/blocked';
import type { Row } from '@/lib/live-store';
import { useItem, useSnapshot } from '@/lib/use-items';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import { ancestors, blockers, children as childRows, extraEntries, linkedTo, relations } from './item-detail-model';
import { GatedMarkdown } from './gated-markdown';
import type { ItemNav } from './item-link';
import { ItemMeta } from './item-meta';
import { RelationList } from './relation-list';

// The whole description opens in a dialog that stays out of the first load.
const DescriptionModal = lazy(() => import('./description-modal').then((m) => ({ default: m.DescriptionModal })));

/** The empty relation groups as one muted line: "Not blocking, not blocked." */
const sentence = (parts: string[]) => {
  const text = parts.join(', ');
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
};

type ItemContentProps = {
  /** The open item. The host mounts the content anew for another item (`key={id}`), so no state of one item leaks into the next. */
  id: string;
  /** Where a related item opens and what scoping the list means. */
  nav: ItemNav;
};

/**
 * The whole item, read only; the host gives the navigation and shows the title in its own header. One column in reading order (also the
 * DOM and Tab order): state, properties, relations, description, attachments, file. From a wide container the properties and the file
 * move to the side column (DetailGrid).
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
  const isArchive = (status: string) => workflow.status(status).archive;
  const extra = useMemo(() => (item ? extraEntries(item.extra) : []), [item]);
  const parent = chain.at(-1);
  const implicit = item?.implicitStatus ? rows.get(item.implicitStatusFrom ?? '') : undefined;

  const blockers_ = item ? blockers(item.activeBlockers, item.blockedBy, rows) : [];
  const blocking = item ? relations(item.blockedItems, row?.blockingIds ?? [], rows, isArchive) : [];
  const blockedBy = item ? relations(item.blockedBy, row?.blockedByIds ?? [], rows, isArchive) : [];
  const hasProps = (row?.parentId && parent) || (row && row.tags.length > 0) || extra.length > 0;
  const emptyGroups = [kids.length === 0 && 'no children', blocking.length === 0 && 'not blocking', blockedBy.length === 0 && 'not blocked'].filter(
    (text): text is string => !!text
  );
  // The embeds a person loaded, shared by the preview and the dialog; the dialog returns the focus to its button.
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  const load = useCallback((key: string) => setLoaded((prev) => new Set(prev).add(key)), []);
  const [reading, setReading] = useState(false);
  const readAll = useRef<HTMLButtonElement>(null);

  return (
    <DetailGrid
      data-testid="details"
      lead={[
        !stored && item && <ItemMeta key="header" id={id} row={row} title={item.title} />,
        (blocked || item?.implicitStatus) && (
          <Section key="state" title="State" labelOnly>
            {item?.implicitStatus && (
              <Text variant="meta" data-testid="implicit-status">
                {item.implicitStatus} from {implicit?.title ?? item.implicitStatusFrom}
              </Text>
            )}
            {blocked && (
              <Badge appearance="outline" data-testid="blocked">
                Blocked
              </Badge>
            )}
            {blockers_.length > 0 && (
              <RelationList
                nav={nav}
                label="Active blockers"
                rowTestId="blocker"
                entries={blockers_.map((b) => ({ id: b.id, title: b.title, status: b.status, note: b.fromParent ? 'from a parent' : undefined }))}
              />
            )}
          </Section>
        )
      ]}
      side={
        hasProps && (
          <Section title="Properties">
            <DescriptionList>
              {row?.parentId && parent && (
                <DescriptionItem label="Parent" testId="parent">
                  {chain.length > 1 && (
                    <Breadcrumb
                      label="Ancestors"
                      items={chain.slice(0, -1).map((a) => (a.row ? { id: a.id, label: a.row.title, onSelect: () => nav.scope(a.id) } : { id: a.id, label: a.id }))}
                    />
                  )}
                  {parent.row ? (
                    <RelationList nav={nav} entries={[{ id: parent.id, title: parent.row.title, status: parent.row.status }]} />
                  ) : (
                    <Text variant="id">{parent.id}</Text>
                  )}
                </DescriptionItem>
              )}
              {row && row.tags.length > 0 && (
                <DescriptionItem label="Tags">
                  <List direction="row" label="Tags">
                    {row.tags.map((tag) => (
                      <Badge key={tag} appearance="outline">
                        {tag}
                      </Badge>
                    ))}
                  </List>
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
            <RelationList nav={nav} rowTestId="child" entries={kids} />
          </Section>
        ),
        blocking.length > 0 && (
          <Section key="blocking" title="Blocking">
            <RelationList nav={nav} rowTestId="relation" entries={blocking.map((r) => ({ ...r, otherSide: !r.here }))} />
          </Section>
        ),
        blockedBy.length > 0 && (
          <Section key="blocked-by" title="Blocked by">
            <RelationList nav={nav} rowTestId="relation" entries={blockedBy.map((r) => ({ ...r, otherSide: !r.here }))} />
          </Section>
        ),
        item !== undefined && emptyGroups.length > 0 && (
          <Text key="no-relations" variant="description" data-testid="no-relations">
            {emptyGroups.length === 3 ? 'No children, not blocking, not blocked.' : sentence(emptyGroups)}
          </Text>
        ),
        item && item.body.trim() !== '' && (
          <Section key="description" title="Description">
            <Disclosure form="preview" openLabel="Read full description" onOpen={() => setReading(true)} openRef={readAll}>
              <GatedMarkdown source={item.body} loaded={loaded} onLoad={load} />
            </Disclosure>
            {reading && (
              <Suspense fallback={null}>
                <DescriptionModal title={row?.title ?? item.title} source={item.body} loaded={loaded} onLoad={load} onClose={() => setReading(false)} returnTo={readAll} />
              </Suspense>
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
