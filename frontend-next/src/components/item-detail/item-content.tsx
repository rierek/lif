import { Fragment, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { useQuery } from 'urql';
import { ItemBodyDocument } from '@/graphql/generated';
import { useBlocked, useBlockedSettled } from '@/lib/blocked';
import type { Row } from '@/lib/live-store';
import { useItem, useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { StatusDot } from '@/lib/workflow-badge';
import type { OrderConfig } from '@/lib/order';
import {
  ancestors,
  blockers,
  children as childRows,
  extraEntries,
  formatStamp,
  linkedTo,
  nextAsk,
  relations,
  relativeStamp,
  type Asked,
  type Relation
} from './item-detail-model';
import { ItemTags } from '@/components/item-edit/tag-picker';
import { Description } from './description';
import { ItemMeta } from './header-meta';
import { ParentControls } from './parent-controls';

/** What the host of the content decides: where an item opens and what scoping the list means. */
export interface ItemNav {
  /** The address of an item, for the link (copy, open in a new tab). */
  href: (id: string) => string;
  /** Open an item in the same drawer. */
  open: (id: string) => void;
  /** Scope the list to an item; the drawer stays open on the item it shows. */
  scope: (id: string) => void;
}

function ItemLink({ nav, id, title, children }: { nav: ItemNav; id: string; title?: string; children: ReactNode }) {
  const go = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // the browser opens it
    event.preventDefault();
    nav.open(id);
  };
  return (
    <a href={nav.href(id)} onClick={go} title={title} className="min-w-0 flex-1 line-clamp-2 wrap-anywhere underline-offset-2 hover:underline">
      {children}
    </a>
  );
}

// A related item is a status dot and its title; the title gets the room (two lines at most, the full title in the tooltip).
const rowClass = 'flex items-start gap-2 py-1';
// A relation entry: dot, muted ID, title, status name, at the size of a property value.
const entryClass = `${rowClass} text-sm leading-5`;
const mutedSmall = 'shrink-0 text-xs leading-5 text-text-muted';

/** The content of a relation entry; the caller owns the `li` and any trailing mark. */
function RelatedEntry({ nav, id, title, status, done }: { nav: ItemNav; id: string; title: string; status: string; done?: boolean }) {
  const name = useWorkflow().status(status).name;
  return (
    <>
      <StatusDot status={status} glyph={false} />
      <span data-testid="entry-id" title={id} className="min-w-0 max-w-[30%] truncate font-mono text-xs leading-5 text-text-muted">
        {id}
      </span>
      <ItemLink nav={nav} id={id} title={title}>
        <span className={done ? 'text-text-muted line-through' : undefined}>{title}</span>
      </ItemLink>
      <span data-testid="entry-status" className={mutedSmall}>
        {name}
      </span>
    </>
  );
}
// Every main-column item: pinned to column 1, so the main items stack there whatever the side column holds (properties or none).
const mainCol = '@3xl:col-start-1';

function Group({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`grid grid-cols-1 gap-1 ${mainCol}`}>
      <h3 id={id} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
        {title}
        {count !== undefined && <span className="ml-1 font-normal">({count})</span>}
      </h3>
      {children}
    </section>
  );
}

/** The empty relation groups as one muted line: "Not blocking, not blocked." */
const sentence = (parts: string[]) => {
  const text = parts.join(', ');
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
};

const OTHER_SIDE = 'Listed on the other item';

function RelationList({ nav, entries }: { nav: ItemNav; entries: Relation[] }) {
  return (
    <ul>
      {entries.map((entry) => (
        <li key={entry.id} data-testid="relation" data-done={entry.done} className={entryClass}>
          <RelatedEntry nav={nav} id={entry.id} title={entry.title} status={entry.status} done={entry.done} />
          {!entry.here && (
            <svg
              role="img"
              aria-label={OTHER_SIDE}
              data-testid="listed-other"
              viewBox="0 0 16 16"
              className="mt-[3px] size-3.5 shrink-0 text-text-muted"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <title>{OTHER_SIDE}</title>
              <path d="M2 5h11M10 2l3 3-3 3M14 11H3M6 8l-3 3 3 3" />
            </svg>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A value of an extra key: long prose shows two lines and opens in place. */
function Value({ value }: { value: string }) {
  const long = value.length > 100 || value.includes('\n');
  const [more, setMore] = useState(false);
  return (
    <>
      <span className={long && !more ? 'line-clamp-2 whitespace-pre-wrap wrap-anywhere' : 'block whitespace-pre-wrap wrap-anywhere'}>{value}</span>
      {long && (
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="text-xs text-text-muted underline-offset-2 hover:underline">
          {more ? 'Show less' : 'Show more'}
        </button>
      )}
    </>
  );
}

function Prop({ label, testId, labelId, children }: { label: string; testId?: string; labelId?: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt id={labelId} data-testid={testId && `${testId}-key`} className="pt-0.5 text-xs text-text-muted wrap-anywhere">
        {label}
      </dt>
      <dd data-testid={testId} className="min-w-0">
        {children}
      </dd>
    </div>
  );
}

const Heading = ({ id, children }: { id: string; children: ReactNode }) => (
  <h3 id={id} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
    {children}
  </h3>
);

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
  const asked = useRef<Asked | null>(null);
  useEffect(() => {
    const { ask, last } = nextAsk(asked.current, { ready, outer, active, etag: stored?.etag, answer: item, answerEtag: item?.etag });
    asked.current = last;
    if (ask) refetch({ requestPolicy: 'network-only' });
  }, [ready, stored?.etag, item, outer, active]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const propsId = `${useId()}-properties`;
  const fileId = `${useId()}-file`;
  const tagsId = `${useId()}-tags`;
  // A live item always has its Properties (Change parent, Tags); an archived one only when it has something to list.
  const hasProps = stored !== undefined || (row?.parentId && parent) || (row && row.tags.length > 0) || extra.length > 0;

  // One column, in reading order (also the DOM and Tab order): state, properties, relations, description, attachments, file. From the `@3xl`
  // width of the container on, the properties and the file move to the side column by grid placement; the rest stays in the main column.
  // `main` is the number of main-column items: the properties span those rows plus a flexible last row, the file sits below them.
  const showHeader = !stored && item !== undefined;
  const showState = blocked || !!item?.implicitStatus;
  const showDescription = item !== undefined && item.body.trim() !== '';
  const showAttachments = item !== undefined && item.attachments.length > 0;
  const emptyGroups = [kids.length === 0 && 'no children', blocking.length === 0 && 'not blocking', blockedBy.length === 0 && 'not blocked'].filter(
    (text): text is string => !!text
  );
  const main = [
    showHeader,
    showState,
    !!error,
    missing,
    !data && !error,
    kids.length > 0,
    blocking.length > 0,
    blockedBy.length > 0,
    item !== undefined && emptyGroups.length > 0,
    showDescription,
    showAttachments
  ].filter(Boolean).length;
  const layout = {
    '--main': main + 1,
    '--file': hasProps ? main + 2 : 1,
    '--file-span': hasProps ? 1 : main + 1,
    '--rows': `${main > 0 ? `repeat(${main}, auto) ` : ''}1fr auto`
  } as CSSProperties;

  return (
    <div className="@container">
      <article
        data-testid="details"
        style={layout}
        className="grid grid-cols-1 gap-5 @3xl:grid-cols-[minmax(0,75ch)_20rem] @3xl:justify-center @3xl:gap-x-8 @3xl:[grid-template-rows:var(--rows)]"
      >
        {!stored && item && (
          <header className={`grid grid-cols-1 gap-1 ${mainCol}`}>
            <h2 data-testid="title" className="text-base font-semibold">
              {item.title}
            </h2>
            <ItemMeta id={id} row={row} />
          </header>
        )}
        {(blocked || item?.implicitStatus) && (
          <section aria-label="State" className={`grid grid-cols-1 gap-1 ${mainCol}`}>
            {item?.implicitStatus && (
              <p data-testid="implicit-status" className="text-xs text-text-muted">
                {item.implicitStatus} from {implicit?.title ?? item.implicitStatusFrom}
              </p>
            )}
            {blocked && (
              <span data-testid="blocked" className="w-fit rounded-sm border border-border-strong px-1 text-xs text-text-muted">
                Blocked
              </span>
            )}
            {blockers_.length > 0 && (
              <ul aria-label="Active blockers">
                {blockers_.map((blocker) => (
                  <li key={blocker.id} data-testid="blocker" className={entryClass}>
                    <RelatedEntry nav={nav} id={blocker.id} title={blocker.title} status={blocker.status} />
                    {blocker.fromParent && <span className={mutedSmall}>from a parent</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {hasProps && (
          <section aria-labelledby={propsId} className="grid grid-cols-1 gap-1 @3xl:col-start-2 @3xl:row-start-1 @3xl:row-span-(--main) @3xl:self-start">
            <Heading id={propsId}>Properties</Heading>
            <dl className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
              {row && (
                <Prop label="Parent" testId="parent">
                  {parent && chain.length > 1 && (
                    <nav aria-label="Ancestors" className="text-xs text-text-muted">
                      <ol className="flex flex-wrap gap-x-1">
                        {chain.slice(0, -1).map((ancestor) => (
                          <li key={ancestor.id} className="after:ml-1 after:content-['/']">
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
                  {!parent ? (
                    <p className="text-text-muted">No parent</p>
                  ) : parent.row ? (
                    <p className={rowClass}>
                      <StatusDot status={parent.row.status} />
                      <ItemLink nav={nav} id={parent.id} title={parent.row.title}>
                        {parent.row.title}
                      </ItemLink>
                    </p>
                  ) : (
                    <p>{parent.id}</p>
                  )}
                  <ParentControls id={id} parentId={row.parentId} />
                </Prop>
              )}
              {stored && (
                <Prop label="Tags" testId="tags" labelId={tagsId}>
                  <ItemTags id={id} labelledBy={tagsId} />
                </Prop>
              )}
              {!stored && row && row.tags.length > 0 && (
                <Prop label="Tags">
                  <ul aria-label="Tags" className="flex flex-wrap gap-1">
                    {row.tags.map((tag) => (
                      <li key={tag} className="rounded-sm border border-border px-1 text-xs">
                        {tag}
                      </li>
                    ))}
                  </ul>
                </Prop>
              )}
              {extra.map(({ key, value }) => (
                <Prop key={key} label={key} testId="extra">
                  <Value value={value} />
                </Prop>
              ))}
            </dl>
          </section>
        )}
        {error && <p role="alert" className={mainCol}>The item could not be loaded: {error.message}</p>}
        {missing && <p role="alert" className={mainCol}>This item does not exist.</p>}
        {!data && !error && <p role="status" className={mainCol}>Loading</p>}

        {kids.length > 0 && (
          <Group title="Children" count={kids.length}>
            <ul>
              {kids.map((child) => (
                <li key={child.id} data-testid="child" className={entryClass}>
                  <RelatedEntry nav={nav} id={child.id} title={child.title} status={child.status} />
                </li>
              ))}
            </ul>
          </Group>
        )}
        {blocking.length > 0 && (
          <Group title="Blocking" count={blocking.length}>
            <RelationList nav={nav} entries={blocking} />
          </Group>
        )}
        {blockedBy.length > 0 && (
          <Group title="Blocked by" count={blockedBy.length}>
            <RelationList nav={nav} entries={blockedBy} />
          </Group>
        )}
        {item !== undefined && emptyGroups.length > 0 && (
          <p data-testid="no-relations" className={`text-sm text-text-muted ${mainCol}`}>
            {emptyGroups.length === 3 ? 'No children, not blocking, not blocked.' : sentence(emptyGroups)}
          </p>
        )}

        {item && item.body.trim() !== '' && (
          <Group title="Description">
            <Description title={row?.title ?? item.title} source={item.body} />
          </Group>
        )}
        {item && item.attachments.length > 0 && (
          <Group title="Attachments">
            <ul className="grid gap-1">
              {item.attachments.map((name) => (
                <li key={name} className="wrap-anywhere">
                  {name}
                </li>
              ))}
            </ul>
          </Group>
        )}

        {item && (
          <section aria-labelledby={fileId} className="grid grid-cols-1 gap-1 @3xl:col-start-2 @3xl:row-start-(--file) @3xl:row-span-(--file-span) @3xl:self-start">
            <Heading id={fileId}>File</Heading>
            <div className="text-xs text-text-muted">
              <p data-testid="file-times">
                Created{' '}
                {row?.createdAt ? <time dateTime={row.createdAt} title={formatStamp(row.createdAt)}>{relativeStamp(row.createdAt)}</time> : null}
                {' · '}Updated{' '}
                {row?.updatedAt ? <time dateTime={row.updatedAt} title={formatStamp(row.updatedAt)}>{relativeStamp(row.updatedAt)}</time> : null}
                {row?.order ? (
                  <>
                    {' · '}Order{' '}
                    <span data-testid="order" className="font-mono">
                      {row.order}
                    </span>
                  </>
                ) : null}
              </p>
              {/* The path breaks at its slashes; a single long name breaks only when nothing else fits. */}
              <p data-testid="path" className="font-mono [overflow-wrap:anywhere]">
                {item.path.split('/').map((part, at, all) => (
                  <Fragment key={at}>
                    {part}
                    {at < all.length - 1 && (
                      <>
                        /<wbr />
                      </>
                    )}
                  </Fragment>
                ))}
              </p>
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
