import { CornerLeftUp, CornerUpRight } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import type { Row } from '@/lib/live-store';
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
import { blockers, children as childRows, extraEntries, relations } from './item-detail-model';
import { GatedMarkdown } from './gated-markdown';
import type { ItemDetail } from './use-item-detail';
import { ItemLink, type ItemNav } from './item-link';
import { ItemMeta } from './item-meta';

// The whole description opens in a dialog that stays out of the first load.
const DescriptionModal = lazyPart(() => import('./description-modal').then((m) => m.DescriptionModal));

/** The label of a link the other item lists, so a person knows where to change it. */
const OTHER_SIDE = { label: 'on the other item', icon: CornerUpRight };
const FROM_PARENT = { label: 'from a parent', icon: CornerLeftUp };

type ItemContentProps = {
  /** The open item. The host mounts the content anew for another item (`key={id}`), so no state of one item leaks into the next. */
  id: string;
  /** Where a related item opens and what scoping the list means. */
  nav: ItemNav;
  /** What the host's `useItemDetail` of the item knows: the host asks, so the edit form reads the same answer. */
  detail: ItemDetail;
};

/**
 * The whole item, read only; the host gives the navigation and shows the title in its own header. One column in reading order (also the
 * DOM and Tab order): properties, children, dependencies, description, attachments, file. From a wide container the properties and the
 * file move to the side column (DetailGrid).
 */
export function ItemContent({ id, nav, detail }: ItemContentProps) {
  const workflow = useWorkflow();
  const { stored, rows, data, error, item, row, chain, loaded, load } = detail;
  const missing = data?.item === null; // a request that failed as a whole answers no `data` at all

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
          .map((b) => ({ row: b, chips: [FROM_PARENT] }))
      ]
    : [];
  const blocking = item ? relations(item.blockedItems, row?.blockingIds ?? [], rows).map((r) => ({ row: r, chips: r.here ? undefined : [OTHER_SIDE] })) : [];
  // IDs of the description that are items open like the rows above.
  const itemLinks = { rows, selfId: id, nav };
  // The dialog returns the focus to its button.
  const [reading, setReading] = useState(false);
  const readAll = useRef<HTMLButtonElement>(null);

  return (
    <DetailGrid
      data-testid="details"
      lead={!stored && item && <ItemMeta key="header" id={id} row={row} title={item.title} />}
      side={
        // The status of a live item is the drawer head's menu; Properties names it only for an archived one (that head shows no menu).
        ((!stored && row) || item?.implicitStatus || (row?.parentId && parent) || extra.length > 0) && (
          <Section title="Properties">
            <DescriptionList>
              {!stored && row && (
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
                  <GatedMarkdown source={item.body} loaded={loaded} onLoad={load} itemLinks={itemLinks} />
                </Disclosure>
                {reading && (
                  <Suspense fallback={null}>
                    <DescriptionModal title={row?.title ?? item.title} source={item.body} loaded={loaded} onLoad={load} itemLinks={itemLinks} onClose={() => setReading(false)} returnTo={readAll} />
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
            <Text variant="code" tone="dim" data-testid="path">
              {item.path}
            </Text>
          </Section>
        )
      }
    />
  );
}
