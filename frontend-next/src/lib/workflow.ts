import { useSyncExternalStore } from 'react';
import type { Client } from 'urql';
import { WorkflowDocument, type WorkflowQuery, type WorkflowValueFragment } from '@/graphql/generated';
import { statusGlyph, typeGlyph, type Glyph } from './glyphs';

/** One configured status, type or priority. `known` is false for a name the configuration lacks. */
export interface Entry {
  name: string;
  /** The API value: a Catppuccin tone name, `#rrggbb`, or empty. Use `colorValue` for CSS. */
  color: string;
  /** Position in the config order; `Infinity` when unknown, so unknown names sort last. */
  order: number;
  /** Narrow-view code: the configured one, else the upper-cased first letter. */
  short: string;
  /** Statuses: an item in this status belongs in the archive. */
  archive: boolean;
  /** Statuses: the close mutation that sets it, so a move there asks its dialog. Else null. */
  closedBy?: WorkflowValueFragment['closedBy'];
  /** Statuses: the one `lif start` sets, the status of work under way. */
  started: boolean;
  /** Types: hierarchy rank (a parent has a smaller rank); null for statuses and priorities. */
  rank: number | null;
  emphasis: boolean;
  /** Priorities: the compact glyph; empty when there is none. */
  symbol: string;
  /** Statuses and types: the configured or built-in description; empty when there is none. */
  description: string;
  /** Types: false when hidden from roadmap views. */
  roadmap: boolean;
  /** Types: the complete set of allowed parent types; null lets the rank rule decide. */
  allowedParents: readonly string[] | null;
  /** Types: the types an item of this type may hold, by the server's rule; empty when it can have no children. Else null. */
  childTypes?: readonly string[] | null;
  known: boolean;
}

/** A status or a type: an entry with the glyph the Icon atom draws (src/lib/glyphs.ts). */
export interface GlyphEntry extends Entry {
  glyph: Glyph;
}

export interface Workflow {
  /** False until the first load; the lists are empty then and every name reads as unknown. */
  ready: boolean;
  statuses: readonly GlyphEntry[];
  types: readonly GlyphEntry[];
  priorities: readonly Entry[];
  /** What a create form starts with. */
  defaults: { status: string; type: string; priority: string };
  /** The configured ID prefixes. */
  prefixes: readonly string[];
  status(name: string): GlyphEntry;
  type(name: string): GlyphEntry;
  priority(name: string): Entry;
}

function entry(value: WorkflowValueFragment, order: number): Entry {
  return {
    name: value.name,
    color: value.color,
    order,
    short: value.short ?? value.name.charAt(0).toUpperCase(),
    archive: value.archive ?? false,
    closedBy: value.closedBy,
    started: value.started,
    rank: value.rank ?? null,
    emphasis: value.emphasis ?? false,
    symbol: value.symbol ?? '',
    description: value.description ?? '',
    roadmap: value.roadmap ?? true,
    allowedParents: value.allowedParents ?? null,
    childTypes: value.childTypes,
    known: true
  };
}

/** A name the configuration lacks: shown as it is, in the neutral colour. */
function unknownEntry(name: string): Entry {
  return {
    name,
    color: '',
    order: Infinity,
    short: name.charAt(0).toUpperCase(),
    archive: false,
    started: false,
    rank: null,
    emphasis: false,
    symbol: '',
    description: '',
    roadmap: true,
    allowedParents: null,
    known: false
  };
}

function lookup<E extends Entry>(list: readonly E[], unknown: (name: string) => E): (name: string) => E {
  const byName = new Map(list.map((e) => [e.name, e]));
  return (name) => byName.get(name) ?? unknown(name);
}

export function buildWorkflow(data: WorkflowQuery | null): Workflow {
  const make = (values: readonly WorkflowValueFragment[] = []) => values.map(entry);
  const configured = make(data?.statuses);
  const statusShape = (name: string) => statusGlyph(name, configured);
  const statuses = configured.map((e) => ({ ...e, glyph: statusShape(e.name) }));
  const types = make(data?.types).map((e) => ({ ...e, glyph: typeGlyph(e.name) }));
  const unknownStatus = (name: string): GlyphEntry => ({ ...unknownEntry(name), glyph: statusShape(name) });
  const unknownType = (name: string): GlyphEntry => ({ ...unknownEntry(name), glyph: typeGlyph(name) });
  const priorities = make(data?.priorities);
  return {
    ready: data !== null,
    statuses,
    types,
    priorities,
    defaults: data?.createDefaults ?? { status: '', type: '', priority: '' },
    prefixes: data?.idPrefixes ?? [],
    status: lookup(statuses, unknownStatus),
    type: lookup(types, unknownType),
    priority: lookup(priorities, unknownEntry)
  };
}

/** One section of a grouped item list: a status and its rows. */
export interface Section<T> {
  status: GlyphEntry;
  rows: T[];
}

/**
 * Groups rows by status: every configured status in config order (empty ones too, for board columns),
 * then one section per status the configuration lacks, by name. No row is dropped.
 * Callers must check `workflow.ready` first: before the first load no status is configured, so every row
 * lands in an unknown section.
 */
export function groupByStatus<T extends { status: string }>(workflow: Workflow, rows: Iterable<T>): Section<T>[] {
  const sections = new Map<string, Section<T>>(workflow.statuses.map((status) => [status.name, { status, rows: [] }]));
  const unknown = new Map<string, Section<T>>();
  for (const row of rows) {
    let section = sections.get(row.status) ?? unknown.get(row.status);
    if (!section) {
      section = { status: workflow.status(row.status), rows: [] };
      unknown.set(row.status, section);
    }
    section.rows.push(row);
  }
  return [...sections.values(), ...[...unknown.values()].sort((a, b) => (a.status.name < b.status.name ? -1 : 1))];
}

const NEUTRAL = 'var(--muted-foreground)';
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * The CSS colour of an API colour value: `#rrggbb` as it is, a tone name as the theme variable `--ctp-<tone>`
 * (the theme defines one per Catppuccin tone), empty as the neutral colour.
 */
export function colorValue(color: string): string {
  if (HEX.test(color)) return color;
  return color === '' ? NEUTRAL : `var(--ctp-${color}, ${NEUTRAL})`;
}

type Fetch = () => Promise<WorkflowQuery>;
type Wait = (ms: number) => Promise<void>;

/** The workflow outside React; the first `load` fills it, a failed fetch is retried until it works. */
export function createWorkflowStore() {
  let workflow = buildWorkflow(null);
  const listeners = new Set<() => void>();
  return {
    getSnapshot: (): Workflow => workflow,
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async load(fetch: Fetch, wait: Wait = (ms) => new Promise((r) => setTimeout(r, ms)), retryMs = 2000): Promise<void> {
      for (;;) {
        try {
          workflow = buildWorkflow(await fetch());
          break;
        } catch {
          await wait(retryMs);
        }
      }
      listeners.forEach((fn) => fn());
    }
  };
}

export const workflowStore = createWorkflowStore();

/** Loads the workflow from the config API once per page load (a reload picks up a changed `.lif.yml`). */
export function startWorkflowStore(client: Client, store = workflowStore): Promise<void> {
  return store.load(async () => {
    const result = await client.query(WorkflowDocument, {}, { requestPolicy: 'network-only' });
    if (!result.data) throw result.error ?? new Error('workflow: no data');
    return result.data;
  });
}

export function useWorkflow(): Workflow {
  return useSyncExternalStore(workflowStore.subscribe, workflowStore.getSnapshot);
}
