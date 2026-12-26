import type { Finding } from '@/lib/problems';
// Storybook swaps `@/lib/client` for this module (.storybook/main.ts): same exports, answers from fixtures, no server.
// An operation it does not know fails with its name, so a new operation of the app turns the page stories red.
import { Client, fetchExchange } from 'urql';
import { createConnection } from '@/lib/connection';
import { createMutator } from '@/lib/mutate';
import { ChangeType, type ItemFilter, type ItemRowFragment } from '@/graphql/generated';
import type { SavedViewsAllFragment } from '@/graphql/views/generated';
import { bodies, items, workflow } from '@/testing/items';
import { progressOf } from '@/testing/progress';
import { boardOf } from '@/testing/waves';

let rows: readonly ItemRowFragment[] = items;
// One function per open subscription; each sends the answer for the current rows.
const open = new Set<() => void>();

/** The trash of the sample: items deleted earlier, newest first (the Trash page and Restore work on it). */
const DELETED_EARLIER = ['demo-t012', 'demo-f011', 'demo-t015'].map((id, at) => ({ id, deletedAt: new Date(Date.UTC(2026, 11, 20 - at, 9, 30)).toISOString() }));
/** The attachments of the sample items. */
const ATTACHMENTS: Record<string, string[]> = { 'demo-f004': ['drawer-layout.png', 'review-notes.md'] };
let trash: { id: string; deletedAt: string }[] = [...DELETED_EARLIER];

function setRows(next: readonly ItemRowFragment[]): void {
  rows = next;
  open.forEach((send) => send());
}

/** The saved views of the sample: the starter views of the sample workflow (pkg/views Starter). */
const STARTER: SavedViewsAllFragment['views'] = [
  { id: 'ready', name: 'Ready', query: 'ready=1' },
  { id: 'in-progress', name: 'In progress', query: 'f.status=in-progress' },
  { id: 'roadmap', name: 'Roadmap', query: 'view=roadmap' }
];
let saved: SavedViewsAllFragment = { views: STARTER, home: null, version: '1' };
/** Why the views cannot be read, as a broken views.yml answers. */
let unreadable: string | null = null;

/** The views the next load answers, or `error` for a file the server cannot read. */
export function resetViews(views: SavedViewsAllFragment['views'] = STARTER, { home = null, error = null }: { home?: string | null; error?: string | null } = {}): void {
  saved = { views, home, version: String(Number(saved.version) + 1) };
  unreadable = error;
}

/** Operations the server does not answer as it should: refused with a text, or never (`null`). `reset` takes them back. */
const broken = new Map<string, string | null>();
/** Questions held back: `reset` lets them go, or urql would share the hanging one with the next story. */
let held: (() => void)[] = [];
export const breakOperation = (name: string, refusal: string | null = null) => void broken.set(name, refusal);

/** Replaces the rows and sends every open subscription its new first answer (an INITIAL_SNAPSHOT for the feed). The trash starts over too. */
export function reset(next: readonly ItemRowFragment[] = items): void {
  resetViews();
  broken.clear();
  held.forEach((release) => release());
  held = [];
  trash = [...DELETED_EARLIER];
  setRows(next);
}

/** A write the server refuses: an answer with errors, not a failed request. */
class Refused extends Error {
  constructor(
    message: string,
    readonly code?: string
  ) {
    super(message);
  }
}

/** The items from `from` to `goal`, each waiting for the next; `undefined` when `from` does not wait for `goal`. */
function waitPath(from: string, goal: string, seen = new Set<string>()): string[] | undefined {
  if (from === goal) return [goal];
  seen.add(from);
  for (const next of byId(from)?.blockedByIds ?? []) {
    const path = !seen.has(next) && waitPath(next, goal, seen);
    if (path) return [from, ...path];
  }
}

const fail = (kind: string, name: string) => new Error(`fake client: no answer for ${kind} "${name}"; add it to src/testing/fake-client.ts`);

const finished = new Set(workflow.statuses.filter((s) => s.archive).map((s) => s.name));
const byId = (id: string) => rows.find((r) => r.id === id);
const ref = ({ id, title, status, type }: ItemRowFragment) => ({ id, title, status, type });

/** The blockers of a row that are not in an archive status. */
function activeBlockers(r: ItemRowFragment): ItemRowFragment[] {
  return r.blockedByIds.flatMap((id) => byId(id) ?? []).filter((b) => !finished.has(b.status));
}
/** The row or an ancestor has an active blocker. */
function isBlocked(r: ItemRowFragment): boolean {
  const parent = r.parentId === null ? undefined : byId(r.parentId);
  return activeBlockers(r).length > 0 || (parent !== undefined && isBlocked(parent));
}

/** The row has an ancestor in an archive status (`excludeImplicitTerminal`). */
function hasDoneAncestor(r: ItemRowFragment): boolean {
  const parent = r.parentId === null ? undefined : byId(r.parentId);
  return parent !== undefined && (finished.has(parent.status) || hasDoneAncestor(parent));
}

const containers = new Set(workflow.types.filter((t) => t.rank !== null && t.rank !== undefined && t.rank >= 1 && t.rank <= 3).map((t) => t.name));

/** The rule of `ready: true` on the server (`ApplyReadyFilter`): not blocked (an ancestor's blocker counts), not in progress, draft or archived, no done ancestor, no container type. */
function isReady(r: ItemRowFragment): boolean {
  return !isBlocked(r) && !['in-progress', 'draft'].includes(r.status) && !finished.has(r.status) && !hasDoneAncestor(r) && !containers.has(r.type);
}

// ponytail: the search is a case-insensitive substring of the title, and of the other fields only `ready` is honoured; the server's Bleve syntax and the facets are not reproduced.
function matching(f: ItemFilter | undefined): string[] {
  const q = f?.search?.toLowerCase();
  return rows.filter((r) => (!q || r.title.toLowerCase().includes(q)) && (!f?.ready || isReady(r))).map((r) => r.id);
}

function answer(name: string, variables: Record<string, unknown>): object {
  switch (name) {
    case 'Workflow':
      return workflow;
    case 'Views':
      return { views: saved };
    case 'SetViews':
      saved = { views: variables.views as SavedViewsAllFragment['views'], home: (variables.home as string | null) ?? null, version: String(Number(saved.version) + 1) };
      return { setViews: saved };
    case 'ProjectName':
      return { projectName: 'demo' };
    case 'BlockedCauses': {
      // `activeBlockers`: the row's own unfinished blockers and those of its ancestors.
      const chain = (r: ItemRowFragment | undefined): ItemRowFragment[] => (r ? [...activeBlockers(r), ...chain(r.parentId === null ? undefined : byId(r.parentId))] : []);
      return { items: rows.filter((r) => !r.archived && !finished.has(r.status) && isBlocked(r)).map((r) => ({ id: r.id, activeBlockers: [...new Set(chain(r).map((b) => b.id))].map((id) => ({ id })) })) };
    }
    case 'BlockedIds':
      return { items: rows.filter(isBlocked).map(({ id }) => ({ id })) };
    case 'ItemDeleteInfo': {
      const r = byId(variables.id as string);
      if (!r) return { item: null };
      // The links the linking item holds: a child holds `parent`, an item that is blocked by or blocks this one holds `blocked_by` or `blocking`.
      const incomingLinks = rows.flatMap((o) => [
        ...(o.parentId === r.id ? [{ kind: 'parent', item: o }] : []),
        ...(o.blockedByIds.includes(r.id) ? [{ kind: 'blocked_by', item: o }] : []),
        ...(o.blockingIds.includes(r.id) ? [{ kind: 'blocking', item: o }] : [])
      ]);
      return {
        item: {
          id: r.id,
          title: r.title,
          path: `${r.id}.md`,
          etag: r.etag,
          attachments: ATTACHMENTS[r.id] ?? [],
          incomingLinks: incomingLinks.map(({ kind, item: o }) => ({ kind, item: { id: o.id, title: o.title, type: o.type } }))
        }
      };
    }
    case 'DeleteItem': {
      const r = byId(variables.id as string);
      if (r) {
        trash = [{ id: r.id, deletedAt: new Date().toISOString() }, ...trash];
        setRows(rows.filter((o) => o.id !== r.id));
      }
      return { deleteItem: true };
    }
    case 'TrashedItems':
      return {
        trashedItems: trash.map(({ id, deletedAt }) => {
          const { title, type } = items.find((r) => r.id === id)!;
          return { id, title, type, deletedAt };
        })
      };
    case 'RestoreItem': {
      const id = variables.id as string;
      const r = items.find((o) => o.id === id)!;
      trash = trash.filter((t) => t.id !== id);
      if (!byId(id)) setRows([...rows, r]);
      return { restoreItem: { item: { id, title: r.title }, notRestoredLinks: [] } };
    }
    case 'EmptyTrash': {
      const gone = trash.filter((t) => t.deletedAt <= (variables.before as string));
      trash = trash.filter((t) => !gone.includes(t));
      return { emptyTrash: gone.length };
    }
    case 'ItemIds': {
      const filter = (variables.filter ?? {}) as ItemFilter;
      const ids = matching(filter);
      const of = filter.eligibleParentFor ?? [];
      if (of.length === 0) return { itemIds: ids };
      // ponytail: an eligible parent is a container type (rank 1 to 3) outside the archive and not one of the items; the server's type rule and the descendant check are not reproduced.
      return { itemIds: ids.filter((id) => !of.includes(id) && containers.has(byId(id)!.type) && !finished.has(byId(id)!.status)) };
    }
    case 'UpdateItem': {
      const { id, input } = variables as { id: string; input: { ifMatch: string; title?: string; status?: string; type?: string; priority?: string; parent?: string; addTags?: string[]; removeTags?: string[] } };
      const r = byId(id);
      if (!r) throw new Error(`item not found: ${id}`);
      const tags = [...r.tags.filter((tag) => !input.removeTags?.includes(tag)), ...(input.addTags ?? []).filter((tag) => !r.tags.includes(tag))];
      const next = {
        ...r,
        title: input.title ?? r.title,
        status: input.status ?? r.status,
        type: input.type ?? r.type,
        priority: input.priority ?? r.priority,
        parentId: input.parent === undefined ? r.parentId : input.parent || null,
        tags,
        etag: `${r.etag}+`
      };
      setRows(rows.map((o) => (o.id === id ? next : o)));
      return { updateItem: next };
    }
    case 'CompleteItem':
    case 'ScrapItem': {
      const r = byId(variables.id as string)!;
      const status = workflow.statuses.filter((s) => s.archive)[name === 'CompleteItem' ? 0 : 1]!.name;
      const next = { ...r, status, etag: `${r.etag}+` };
      setRows(rows.map((o) => (o.id === r.id ? next : o)));
      return { [name === 'CompleteItem' ? 'completeItem' : 'scrapItem']: next };
    }
    case 'CreateItem': {
      const { input } = variables as { input: { title: string; type: string; status?: string; priority?: string; parent?: string; tags?: string[]; blocking?: string[]; blockedBy?: string[] } };
      const made = {
        ...items[0]!,
        id: `demo-n${rows.length}`,
        title: input.title,
        type: input.type,
        status: input.status ?? workflow.createDefaults.status,
        priority: input.priority ?? '',
        parentId: input.parent ?? null,
        tags: input.tags ?? [],
        blockingIds: input.blocking ?? [],
        blockedByIds: input.blockedBy ?? [],
        etag: 'new'
      };
      setRows([...rows, made]);
      return { createItem: made };
    }
    case 'AddBlockedBy':
    case 'RemoveBlockedBy': {
      const { id, targetId, ifMatch } = variables as { id: string; targetId: string; ifMatch: string };
      const r = byId(id)!;
      const add = name === 'AddBlockedBy';
      if (ifMatch !== r.etag) throw new Refused(`etag mismatch: ${id}`, 'CONFLICT');
      if (add) {
        if (r.blockedByIds.includes(targetId) || byId(targetId)?.blockingIds.includes(id)) throw new Refused(`${targetId} already blocks ${id}`);
        const path = waitPath(targetId, id);
        if (path) throw new Refused(`adding blocked-by relationship would create cycle: [${[id, ...path].join(' ')}]`);
      }
      const next = { ...r, blockedByIds: add ? [...r.blockedByIds, targetId] : r.blockedByIds.filter((other) => other !== targetId), etag: `${r.etag}+` };
      // A removal takes the link from both files.
      setRows(rows.map((o) => (o.id === id ? next : !add && o.id === targetId ? { ...o, blockingIds: o.blockingIds.filter((other) => other !== id) } : o)));
      return { [add ? 'addBlockedBy' : 'removeBlockedBy']: next };
    }
    case 'ItemState': {
      const r = byId(variables.id as string);
      return { item: r ? { id: r.id, title: r.title, status: r.status, etag: r.etag, archived: r.archived, children: rows.filter((o) => o.parentId === r.id).map(({ id }) => ({ id })) } : null };
    }
    case 'Waves': {
      const id = variables.id as string;
      return { root: byId(id), waves: boardOf(rows, id) };
    }
    case 'ItemBody': {
      const r = byId(variables.id as string);
      if (!r) return { item: null };
      const active = activeBlockers(r);
      return {
        item: {
          ...r,
          body: bodies[r.id] ?? '',
          extra: null,
          path: `${r.id}.md`,
          attachments: [],
          implicitStatus: null,
          implicitStatusFrom: null,
          parent: r.parentId === null ? null : (rows.filter((o) => o.id === r.parentId).map(ref)[0] ?? null),
          children: rows.filter((o) => o.parentId === r.id).map(ref),
          blockedBy: r.blockedByIds.flatMap((id) => byId(id) ?? []).map(ref),
          blockedItems: rows.filter((o) => o.blockedByIds.includes(r.id) || r.blockingIds.includes(o.id)).map(ref),
          activeBlockers: active.map(ref)
        }
      };
    }
    default:
      throw fail('operation', name);
  }
}

/** Every request is a POST (`preferGetMethod: false`); the body names the operation. */
const fakeFetch: typeof fetch = async (_url, init) => {
  const { operationName, variables } = JSON.parse(init!.body as string) as { operationName: string; variables?: Record<string, unknown> };
  try {
    if (operationName === 'Views' && unreadable !== null) return new Response(JSON.stringify({ errors: [{ message: unreadable }] }), { headers: { 'content-type': 'application/json' } });
    if (operationName === 'Waves' && !byId(variables!.id as string))
      return new Response(JSON.stringify({ errors: [{ message: `${variables!.id}: item not found` }] }), { headers: { 'content-type': 'application/json' } });
    const refusal = broken.get(operationName);
    if (refusal === null) await new Promise<void>((release) => held.push(release));
    if (refusal !== undefined) return new Response(JSON.stringify({ errors: [{ message: refusal }] }), { headers: { 'content-type': 'application/json' } });
    const data = answer(operationName, variables ?? {});
    return new Response(JSON.stringify({ data }), { headers: { 'content-type': 'application/json' } });
  } catch (error) {
    if (error instanceof Refused) return new Response(JSON.stringify({ errors: [{ message: error.message, extensions: { code: error.code } }] }), { headers: { 'content-type': 'application/json' } });
    reportError(error); // urql turns a failed fetch into a result error; the report makes the run fail
    throw error;
  }
};

interface Sink {
  next(result: { data?: object; errors?: { message: string }[] }): void;
  error(error: unknown): void;
  complete(): void;
}

/** The findings a page story shows; `reset` empties them. */
let findings: readonly Finding[] = [];
export const setFindings = (next: readonly Finding[]) => {
  findings = next;
};
const report = () => ({ issueCount: findings.filter((f) => !f.warning).length, warningCount: findings.filter((f) => f.warning).length, findings });

/** The part of the graphql-ws client the app uses: `subscribe`. */
export const wsClient = {
  subscribe(payload: { query: string; variables?: Record<string, unknown> | null }, sink: Sink): () => void {
    const name = /^\s*subscription\s+(\w+)/m.exec(payload.query)?.[1] ?? '';
    let send: () => void;
    if (name === 'ItemChanged') {
      // The feed of the app carries no archived item, the feed of the Archive view those alone.
      const archived = payload.variables?.onlyArchived === true;
      send = () => sink.next({ data: { itemChanged: { type: ChangeType.InitialSnapshot, itemId: '', item: null, items: rows.filter((r) => r.archived === archived) } } });
    } else if (name === 'ItemIdsChanged') {
      send = () => sink.next({ data: { itemIdsChanged: matching(payload.variables?.filter as ItemFilter | undefined) } });
    } else if (name === 'ItemCountsChanged') {
      send = () => sink.next({ data: { itemIdsChanged: (payload.variables?.filters as ItemFilter[]).map((filter) => matching(filter).length) } });
    } else if (name === 'IntegrityChanged') {
      send = () => sink.next({ data: { integrityChanged: report() } });
    } else if (name === 'ProgressChanged') {
      send = () => sink.next({ data: { itemIdsChanged: progressOf(rows) } });
    } else throw fail('subscription', name);
    let live = true;
    const push = () => {
      if (!live) return;
      // Only an ID set is broken on purpose: the feed always answers.
      const refusal = name === 'ItemIdsChanged' ? broken.get(name) : undefined;
      if (refusal === undefined) send();
      else if (refusal !== null) sink.next({ errors: [{ message: refusal }] });
    };
    open.add(push);
    queueMicrotask(push); // like a socket: the first answer comes after the call returns
    return () => {
      live = false;
      open.delete(push);
    };
  }
};

/** No socket: the feed is `live` once its first snapshot arrives, and nothing closes it. */
export const connection = createConnection({ on: () => () => {}, terminate() {}, ping() {} });

export const client = new Client({ url: 'fake:graphql', exchanges: [fetchExchange], fetch: fakeFetch, preferGetMethod: false });

export const mutator = createMutator(client, connection);
