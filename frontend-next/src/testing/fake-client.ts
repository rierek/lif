// Storybook swaps `@/lib/client` for this module (.storybook/main.ts): same exports, answers from fixtures, no server.
// An operation it does not know fails with its name, so a new operation of the app turns the page stories red.
import { Client, fetchExchange } from 'urql';
import { createConnection } from '@/lib/connection';
import { createMutator } from '@/lib/mutate';
import { ChangeType, type ItemFilter, type ItemRowFragment } from '@/graphql/generated';
import { bodies, items, workflow } from '@/testing/items';

let rows: readonly ItemRowFragment[] = items;
// One function per open subscription; each sends the answer for the current rows.
const open = new Set<() => void>();

/** Replaces the rows and sends every open subscription its new first answer (an INITIAL_SNAPSHOT for the feed). */
export function reset(next: readonly ItemRowFragment[] = items): void {
  rows = next;
  open.forEach((send) => send());
}

const fail = (kind: string, name: string) => new Error(`fake client: no answer for ${kind} "${name}"; add it to src/testing/fake-client.ts`);

const archived = new Set(workflow.statuses.filter((s) => s.archive).map((s) => s.name));
const byId = (id: string) => rows.find((r) => r.id === id);
const ref = ({ id, title, status }: ItemRowFragment) => ({ id, title, status });

/** The blockers of a row that are not in an archive status. */
function activeBlockers(r: ItemRowFragment): ItemRowFragment[] {
  return r.blockedByIds.flatMap((id) => byId(id) ?? []).filter((b) => !archived.has(b.status));
}
/** The row or an ancestor has an active blocker. */
function isBlocked(r: ItemRowFragment): boolean {
  const parent = r.parentId === null ? undefined : byId(r.parentId);
  return activeBlockers(r).length > 0 || (parent !== undefined && isBlocked(parent));
}

/** The row has an ancestor in an archive status (`excludeImplicitTerminal`). */
function hasDoneAncestor(r: ItemRowFragment): boolean {
  const parent = r.parentId === null ? undefined : byId(r.parentId);
  return parent !== undefined && (archived.has(parent.status) || hasDoneAncestor(parent));
}

const containers = new Set(workflow.types.filter((t) => t.rank !== null && t.rank !== undefined && t.rank >= 1 && t.rank <= 3).map((t) => t.name));

/** The rule of `ready: true` on the server (`ApplyReadyFilter`): not blocked (an ancestor's blocker counts), not in progress, draft or archived, no done ancestor, no container type. */
function isReady(r: ItemRowFragment): boolean {
  return !isBlocked(r) && !['in-progress', 'draft'].includes(r.status) && !archived.has(r.status) && !hasDoneAncestor(r) && !containers.has(r.type);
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
    case 'BlockedIds':
      return { items: rows.filter(isBlocked).map(({ id }) => ({ id })) };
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
    const data = answer(operationName, variables ?? {});
    return new Response(JSON.stringify({ data }), { headers: { 'content-type': 'application/json' } });
  } catch (error) {
    reportError(error); // urql turns a failed fetch into a result error; the report makes the run fail
    throw error;
  }
};

interface Sink {
  next(result: { data: object }): void;
  error(error: unknown): void;
  complete(): void;
}

/** The part of the graphql-ws client the app uses: `subscribe`. */
export const wsClient = {
  subscribe(payload: { query: string; variables?: Record<string, unknown> | null }, sink: Sink): () => void {
    const name = /^\s*subscription\s+(\w+)/m.exec(payload.query)?.[1] ?? '';
    let send: () => void;
    if (name === 'ItemChanged') {
      send = () => sink.next({ data: { itemChanged: { type: ChangeType.InitialSnapshot, itemId: '', item: null, items: rows } } });
    } else if (name === 'ItemIdsChanged') {
      send = () => sink.next({ data: { itemIdsChanged: matching(payload.variables?.filter as ItemFilter | undefined) } });
    } else throw fail('subscription', name);
    let live = true;
    const push = () => live && send();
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
