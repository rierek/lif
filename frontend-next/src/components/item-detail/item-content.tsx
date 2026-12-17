import { useEffect, useId, useMemo, useRef, type MouseEvent, type ReactNode } from 'react';
import { useQuery } from 'urql';
import { MarkdownView } from '@/components/markdown/markdown';
import { ItemBodyDocument } from '@/graphql/generated';
import { useBlocked, useBlockedSettled } from '@/lib/blocked';
import type { Row } from '@/lib/live-store';
import { useItem, useSnapshot } from '@/lib/use-items';
import { PriorityBadge, StatusBadge, TypeBadge } from '@/lib/workflow-badge';
import { useWorkflow } from '@/lib/workflow';
import type { OrderConfig } from '@/lib/order';
import {
  ancestors,
  blockers,
  children as childRows,
  extraEntries,
  formatStamp,
  linkedTo,
  relations,
  type Relation
} from './item-detail-model';

/** What the host of the content decides: where an item opens and what scoping the list means. */
export interface ItemNav {
  /** The address of an item, for the link (copy, open in a new tab). */
  href: (id: string) => string;
  /** Open an item in the same drawer. */
  open: (id: string) => void;
  /** Scope the list to an item; the drawer stays open on the item it shows. */
  scope: (id: string) => void;
}

/** A longer body shows as plain text. */
const BODY_MAX = 30000;

const MARKDOWN_LABELS = {
  copyCode: 'Copy code',
  copied: 'Copied',
  tocTitle: 'Contents',
  diagramLoading: 'Drawing the diagram',
  diagramError: 'The diagram failed'
};

function ItemLink({ nav, id, title, children }: { nav: ItemNav; id: string; title?: string; children: ReactNode }) {
  const go = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // the browser opens it
    event.preventDefault();
    nav.open(id);
  };
  return (
    <a href={nav.href(id)} onClick={go} title={title} className="min-w-[12ch] flex-1 truncate underline-offset-2 hover:underline">
      {children}
    </a>
  );
}

// A related item is one line: the title takes the room and cuts with an ellipsis, the chips stay whole on the right;
// the chips drop below the title only when it would get narrower than 12ch.
const rowClass = 'flex flex-wrap items-center gap-x-2 border-b border-border py-1 last:border-b-0';
const Chips = ({ children }: { children: ReactNode }) => <span className="flex shrink-0 items-center gap-2">{children}</span>;

const None = () => <p className="text-text-muted">None</p>;

function Group({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-1">
      <h3 id={id} className="text-sm font-semibold">
        {title}
        {count !== undefined && <span className="ml-1 font-normal text-text-muted">({count})</span>}
      </h3>
      {children}
    </section>
  );
}

function RelationList({ nav, entries }: { nav: ItemNav; entries: Relation[] }) {
  if (entries.length === 0) return <None />;
  return (
    <ul>
      {entries.map((entry) => (
        <li key={entry.id} data-testid="relation" data-done={entry.done} className={rowClass}>
          <ItemLink nav={nav} id={entry.id} title={entry.title}>
            <span className={entry.done ? 'line-through' : undefined}>{entry.title}</span>
          </ItemLink>
          <Chips>
            <StatusBadge status={entry.status} />
            {entry.done && <span className="text-text-muted">done</span>}
            <span className="text-xs text-text-muted">{entry.here ? 'listed here' : 'listed on the other item'}</span>
          </Chips>
        </li>
      ))}
    </ul>
  );
}

/** The whole item, read only. Mount it with the id of the open item; the host gives the navigation and shows the title in its own header. */
export function ItemContent({ id, nav }: { id: string; nav: ItemNav }) {
  return <Content key={id} id={id} nav={nav} />;
}

function Content({ id, nav }: { id: string; nav: ItemNav }) {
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

  return (
    <article data-testid="details" className="grid grid-cols-1 gap-4 p-4">
      <header className="grid grid-cols-1 gap-2">
        {!stored && item && (
          <h2 data-testid="title" className="text-base font-semibold">
            {item.title}
          </h2>
        )}
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-text-muted">{id}</span>
          {row && <StatusBadge status={row.status} />}
          {item?.implicitStatus && (
            <span data-testid="implicit-status" className="text-text-muted">
              {item.implicitStatus} from {implicit?.title ?? item.implicitStatusFrom}
            </span>
          )}
          {row && <TypeBadge type={row.type} />}
          {row?.priority && <PriorityBadge priority={row.priority} />}
          {blocked && (
            <span data-testid="blocked" className="rounded-sm border border-border-strong px-1 text-xs text-text-muted">
              Blocked
            </span>
          )}
        </p>
        {row && row.tags.length > 0 && (
          <ul aria-label="Tags" className="flex flex-wrap gap-1">
            {row.tags.map((tag) => (
              <li key={tag} className="rounded-sm border border-border px-1 text-xs">
                {tag}
              </li>
            ))}
          </ul>
        )}
        {blocked && item && (
          <ul aria-label="Active blockers">
            {blockers(item.activeBlockers, item.blockedBy, rows).map((blocker) => (
              <li key={blocker.id} data-testid="blocker" className={rowClass}>
                <ItemLink nav={nav} id={blocker.id} title={blocker.title}>
                  {blocker.title}
                </ItemLink>
                <Chips>
                  <StatusBadge status={blocker.status} />
                  {blocker.fromParent && <span className="text-xs text-text-muted">from a parent</span>}
                </Chips>
              </li>
            ))}
          </ul>
        )}
      </header>

      <Group title="Parent">
        {!row?.parentId || !parent ? (
          <None />
        ) : (
          <div className="grid grid-cols-1 gap-1">
            {chain.length > 1 && (
              <nav aria-label="Ancestors">
                <ol className="flex flex-wrap gap-1">
                  {chain.slice(0, -1).map((ancestor) => (
                    <li key={ancestor.id} className="after:ml-1 after:text-text-muted after:content-['/']">
                      {ancestor.row ? (
                        <button type="button" className="underline-offset-2 hover:underline" onClick={() => nav.scope(ancestor.id)}>
                          {ancestor.row.title}
                        </button>
                      ) : (
                        <span>{ancestor.id}</span>
                      )}
                    </li>
                  ))}
                </ol>
              </nav>
            )}
            {parent.row ? (
              <p className={rowClass}>
                <ItemLink nav={nav} id={parent.id} title={parent.row.title}>
                  {parent.row.title}
                </ItemLink>
                <Chips>
                  <StatusBadge status={parent.row.status} />
                </Chips>
              </p>
            ) : (
              <p>{parent.id}</p>
            )}
          </div>
        )}
      </Group>

      <Group title="Children" count={kids.length}>
        {kids.length === 0 ? (
          <None />
        ) : (
          <ul>
            {kids.map((child) => (
              <li key={child.id} data-testid="child" className={rowClass}>
                <ItemLink nav={nav} id={child.id} title={child.title}>
                  {child.title}
                </ItemLink>
                <Chips>
                  <StatusBadge status={child.status} />
                  <TypeBadge type={child.type} />
                  {child.priority && <PriorityBadge priority={child.priority} />}
                </Chips>
              </li>
            ))}
          </ul>
        )}
      </Group>

      {error && <p role="alert">The item could not be loaded: {error.message}</p>}
      {missing && <p role="alert">This item does not exist.</p>}
      {!data && !error && <p role="status">Loading</p>}
      {item && (
        <>
          <Group title="Blocking">
            <RelationList nav={nav} entries={relations(item.blockedItems, row?.blockingIds ?? [], rows, isArchive)} />
          </Group>
          <Group title="Blocked by">
            <RelationList nav={nav} entries={relations(item.blockedBy, row?.blockedByIds ?? [], rows, isArchive)} />
          </Group>
          <Group title="Extra keys">
            {extra.length === 0 ? (
              <None />
            ) : (
              <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
                {extra.map(({ key, value }) => (
                  <div key={key} className="contents">
                    <dt className="font-mono text-xs">{key}</dt>
                    <dd className="whitespace-pre-wrap wrap-anywhere">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Group>
          <Group title="Description">
            {item.body.trim() === '' ? <None /> : <MarkdownView value={item.body} labels={MARKDOWN_LABELS} maxLength={BODY_MAX} />}
          </Group>
          <Group title="Attachments">
            {item.attachments.length === 0 ? (
              <None />
            ) : (
              <ul className="grid gap-1">
                {item.attachments.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            )}
          </Group>
          <Group title="File">
            <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
              <dt>Created</dt>
              <dd>{row ? <time dateTime={row.createdAt ?? undefined}>{row.createdAt ? formatStamp(row.createdAt) : ''}</time> : null}</dd>
              <dt>Updated</dt>
              <dd>{row ? <time dateTime={row.updatedAt ?? undefined}>{row.updatedAt ? formatStamp(row.updatedAt) : ''}</time> : null}</dd>
              <dt>Etag</dt>
              <dd data-testid="etag" className="font-mono break-all">
                {item.etag}
              </dd>
              <dt>Order</dt>
              <dd data-testid="order" className="font-mono">
                {row?.order}
              </dd>
              <dt>Path</dt>
              <dd data-testid="path" className="font-mono break-all">
                {item.path}
              </dd>
            </dl>
          </Group>
        </>
      )}
    </article>
  );
}
