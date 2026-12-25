// The roadmap: release lines with their work, grouped and ordered from the rows of the live store and the traits of the
// workflow. No status or type name is written here: the fixed ranks of the schema say which type is a line (rank 1), which
// types hold work (ranks 1 to 3, the leaf rank is 4) and how siblings rank; `archive` says what is closed; `roadmap: false`
// on a container rank hides the type and everything under it (on the leaf rank it is inert, as in pkg/roadmap). The first archive status in config order is done work (it counts); a later one is dropped (it does not).
import type { Row } from './live-store';
import type { OrderConfig, SortKey } from './order';
import { orderRows } from './order';
import type { Workflow } from './workflow';

/** What a node stands for: an item, a group of lines (Unscheduled, a closed status), a run of done siblings, or the leaves of one type. */
export type NodeKind = 'item' | 'group' | 'run' | 'leaves';

export interface RoadmapNode {
  /** The item id; a prefixed key for a node that folds a set of nodes. */
  key: string;
  row: Row | null;
  kind: NodeKind;
  title: string;
  /** The type of an item, or of the leaves a `leaves` node folds. */
  type: string | null;
  status: string | null;
  /** A count under a group ("12 items"). */
  sub?: string;
  kids: RoadmapNode[];
  parent: RoadmapNode | null;
  /** It can hold rows: it has children or its type holds work. */
  container: boolean;
  /** An open container of a work-holding type without any child. */
  isEmpty: boolean;
  /** Units of work under it (leaves); dropped ones do not count. */
  total: number;
  done: number;
}

export interface RoadmapModel {
  /** Every row the roadmap shows (hidden types left out). */
  rows: Row[];
  /** The open lines; sorted when drawn. */
  open: RoadmapNode[];
  /** The groups after them: Unscheduled, then one per closed status. */
  groups: RoadmapNode[];
  byKey: ReadonlyMap<string, RoadmapNode>;
  /** Containers that start expanded. */
  expanded: ReadonlySet<string>;
  total: number;
}

/** The traits of the workflow the roadmap reads. */
interface Traits {
  rank: (type: string) => number;
  hidden: (type: string) => boolean;
  closed: (status: string | null) => boolean;
  done: string | null;
  active: string | null;
  defaultType: string;
  lineName: string;
  order: OrderConfig;
}

/** The fixed ranks of the schema (pkg/config): a line is rank 1, ranks 1 to 3 hold work, 4 is the leaf rank. */
const LINE_RANK = 1;
const LEAF_RANK = 4;

function traitsOf(workflow: Workflow): Traits {
  // A type without a rank is a leaf (pkg/config RankOf).
  const rank = (type: string) => workflow.type(type).rank ?? LEAF_RANK;
  return {
    rank,
    hidden: (type) => rank(type) < LEAF_RANK && !workflow.type(type).roadmap,
    closed: (status) => status !== null && workflow.status(status).archive,
    done: workflow.statuses.find((s) => s.archive)?.name ?? null,
    active: workflow.statuses[0]?.name ?? null,
    defaultType: workflow.defaults.type,
    lineName: workflow.types.find((t) => t.rank === LINE_RANK)?.name ?? 'line',
    order: {
      statuses: workflow.statuses.map((e) => e.name),
      priorities: workflow.priorities.map((e) => e.name),
      types: workflow.types.map((e) => e.name),
      defaultPriority: workflow.defaults.priority
    }
  };
}

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const indexIn = (list: readonly string[], value: string) => {
  const at = list.indexOf(value);
  return at < 0 ? list.length : at;
};

/**
 * Whether the Roadmap without a sort draws two siblings of one status in different groups, by the rank of their types or in a set of
 * leaves: a move of one past the other then changes no row.
 */
export function roadmapApart(rows: ReadonlyMap<string, Row>, workflow: Workflow): (a: Row, b: Row) => boolean {
  const t = traitsOf(workflow);
  const parents = new Set<string>();
  for (const row of rows.values()) if (row.parentId) parents.add(row.parentId);
  const inSets = (row: Row) => row.type !== t.defaultType && t.rank(row.type) === LEAF_RANK && !parents.has(row.id);
  /** The type of the set a row stands in (`leafSets`), else nothing. */
  const set = (row: Row) => {
    if (!inSets(row)) return '';
    let count = 0;
    for (const other of rows.values()) if (other.parentId === row.parentId && other.type === row.type && inSets(other)) count++;
    return count > 1 ? row.type : '';
  };
  return (a, b) => t.rank(a.type) !== t.rank(b.type) || set(a) !== set(b);
}

/** Higher-rank types first (epics before features before work), then lif's own order: status, manual order, priority, title. */
function naturalOf(t: Traits) {
  return (a: RoadmapNode, b: RoadmapNode): number => {
    const x = a.row!;
    const y = b.row!;
    return (
      t.rank(x.type) - t.rank(y.type) ||
      indexIn(t.order.statuses, x.status) - indexIn(t.order.statuses, y.status) ||
      (x.order && !y.order ? -1 : !x.order && y.order ? 1 : x.order && y.order && x.order !== y.order ? (x.order < y.order ? -1 : 1) : 0) ||
      indexIn(t.order.priorities, x.priority) - indexIn(t.order.priorities, y.priority) ||
      x.title.localeCompare(y.title)
    );
  };
}

const itemNode = (row: Row): RoadmapNode => ({
  key: row.id,
  row,
  kind: 'item',
  title: row.title,
  type: row.type,
  status: row.status,
  kids: [],
  parent: null,
  container: false,
  isEmpty: false,
  total: 0,
  done: 0
});

function folded(key: string, kind: NodeKind, title: string, kids: RoadmapNode[], status: string | null = null, sub?: string, type: string | null = null): RoadmapNode {
  return {
    key,
    row: null,
    kind,
    title,
    type,
    status,
    sub,
    kids,
    parent: null,
    container: true,
    isEmpty: false,
    total: kids.reduce((sum, k) => sum + k.total, 0),
    done: kids.reduce((sum, k) => sum + k.done, 0)
  };
}

const walk = (n: RoadmapNode, visit: (n: RoadmapNode) => void) => {
  visit(n);
  n.kids.forEach((k) => walk(k, visit));
};

/** The tree of the roadmap from the rows of the store. */
export function buildModel(source: Iterable<Row>, workflow: Workflow): RoadmapModel {
  const t = traitsOf(workflow);
  const natural = naturalOf(t);
  const all = new Map<string, Row>();
  for (const row of source) all.set(row.id, row);
  // A hidden container type takes its whole subtree out (pkg/roadmap HiddenSubtrees).
  const out = new Map<string, boolean>();
  const isOut = (row: Row): boolean => {
    let v = out.get(row.id);
    if (v === undefined) {
      const parent = row.parentId ? all.get(row.parentId) : undefined;
      v = t.hidden(row.type) || (parent !== undefined && isOut(parent));
      out.set(row.id, v);
    }
    return v;
  };
  const rows = [...all.values()].filter((row) => !isOut(row));
  const nodes = new Map(rows.map((row) => [row.id, itemNode(row)]));
  const roots: RoadmapNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.row!.parentId ? nodes.get(n.row!.parentId) : undefined;
    if (parent) {
      parent.kids.push(n);
      n.parent = parent;
    } else roots.push(n);
  }
  // Progress counts leaves: a node without children is one unit of work; a dropped one is left out.
  const count = (n: RoadmapNode) => {
    n.kids.forEach(count);
    const holds = t.rank(n.type!) < LEAF_RANK;
    n.container = n.kids.length > 0 || holds;
    n.isEmpty = !n.kids.length && holds && !t.closed(n.status);
    if (n.kids.length) {
      n.total = n.kids.reduce((sum, k) => sum + k.total, 0);
      n.done = n.kids.reduce((sum, k) => sum + k.done, 0);
    } else {
      n.total = t.closed(n.status) && n.status !== t.done ? 0 : 1;
      n.done = n.status === t.done ? 1 : 0;
    }
  };
  roots.forEach(count);

  const lines = roots.filter((r) => t.rank(r.type!) === LINE_RANK);
  const loose = roots.filter((r) => t.rank(r.type!) !== LINE_RANK);
  const open = lines.filter((m) => !t.closed(m.status));
  const groups: RoadmapNode[] = [];
  if (loose.length) groups.push(folded('g:unscheduled', 'group', 'Unscheduled', loose, null, `${loose.reduce((sum, k) => sum + k.total, 0)} items`));
  for (const status of workflow.statuses.filter((s) => s.archive)) {
    const kids = lines.filter((m) => m.status === status.name);
    if (kids.length) groups.push(folded(`g:${status.name}`, 'group', capital(status.name), kids, status.name, `${kids.length} ${t.lineName}s`));
  }
  groups.forEach((g) => g.kids.forEach((k) => (k.parent = g)));

  const byKey = new Map<string, RoadmapNode>();
  [...open, ...groups].forEach((r) => walk(r, (n) => byKey.set(n.key, n)));

  // Open at first: the active lines and their first active container, else the first closed group; small leaf groups.
  const expanded = new Set<string>();
  const firstActive = (n: RoadmapNode) => [...n.kids].sort(natural).find((k) => k.status === t.active && k.container);
  for (const line of open.filter((m) => m.status === t.active)) {
    expanded.add(line.key);
    const first = firstActive(line);
    if (first) expanded.add(first.key);
  }
  const closedGroups = groups.filter((g) => g.status !== null);
  if (!open.length && closedGroups.length) expanded.add(closedGroups[0]!.key);
  [...open, ...groups].forEach((r) =>
    walk(r, (n) => {
      for (const [type, leaves] of leafSets(n, t)) if (leaves.length >= 2 && leaves.length < 5) expanded.add(leavesKey(n, type));
    })
  );

  const top = [...open, ...groups];
  return {
    rows,
    open,
    groups,
    byKey,
    expanded,
    total: top.reduce((sum, r) => sum + r.total, 0)
  };
}

const leavesKey = (n: RoadmapNode, type: string) => `leaves:${type}:${n.key}`;

/** The childless children of a leaf-rank type other than the default type (bugs among tasks): they fold into one row per type. */
function leafSets(n: RoadmapNode, t: Traits): Map<string, RoadmapNode[]> {
  const sets = new Map<string, RoadmapNode[]>();
  for (const k of n.kids) {
    if (k.kind !== 'item' || k.kids.length || k.type === t.defaultType || t.rank(k.type!) !== LEAF_RANK) continue;
    sets.set(k.type!, [...(sets.get(k.type!) ?? []), k]);
  }
  return sets;
}

/* ---------- rows ---------- */

export interface RoadmapView {
  /** A search or a filter is set: only matches and their ancestors show, and sections open to them. */
  filtering: boolean;
  /** Ids that pass the search and the filters. */
  matched: ReadonlySet<string>;
  hideDone: boolean;
  /** Runs of done siblings fold into one row. */
  fold: boolean;
  /** The sort keys of the view; none is the roadmap's own order. */
  sort: readonly SortKey[];
}

export type NoteKind = 'empty' | 'done';

export interface RoadmapRow {
  key: string;
  node: RoadmapNode;
  depth: number;
  /** Position among the shown siblings, and their count. */
  pos: number;
  size: number;
  open: boolean;
  /** A line under an open container that shows no rows: it has none yet, or all are done and hidden. */
  note?: NoteKind;
  /** Shown as the way to a match, not as a match. */
  context: boolean;
  /** This row opens a section that has rows under it: the guide line starts here. */
  sectionStart: boolean;
  /** Depths of the open ancestors whose section continues through this row. */
  through: number[];
  /** Depths of the open ancestors whose section ends with this row. */
  ends: number[];
}

/** The visible rows in order. `expanded` says which containers are open; a filter opens every container that holds a match. */
export function flatten(model: RoadmapModel, workflow: Workflow, view: RoadmapView, expanded: ReadonlySet<string>): RoadmapRow[] {
  const t = traitsOf(workflow);
  const natural = naturalOf(t);
  const order = (nodes: RoadmapNode[]): RoadmapNode[] => {
    const items = nodes.filter((n) => n.row);
    const sorted = view.sort.length ? orderRows(items.map((n) => n.row!), view.sort, false, t.order).map((row) => items.find((n) => n.row === row)!) : [...items].sort(natural);
    return [...sorted, ...nodes.filter((n) => !n.row)];
  };
  const memo = new Map<RoadmapNode, boolean>();
  const shown = (n: RoadmapNode): boolean => {
    let v = memo.get(n);
    if (v === undefined) {
      v = !(view.hideDone && t.closed(n.status)) && (!view.filtering || view.matched.has(n.key) || n.kids.some(shown));
      memo.set(n, v);
    }
    return v;
  };

  // Siblings as drawn: ordered, filtered, done runs and leaf sets folded.
  const arrange = (n: RoadmapNode): RoadmapNode[] => {
    const sorted = order(n.kids);
    const visible = sorted.filter(shown);
    // The closed groups list their lines one by one: a run there would hide them.
    const folding = view.fold && !view.filtering && !view.hideDone && !(n.kind === 'group' && n.status !== null);
    const runs = (kids: RoadmapNode[]) => {
      if (!folding) return kids;
      const result: RoadmapNode[] = [];
      let run: RoadmapNode[] = [];
      const end = () => {
        if (run.length > 1) result.push({ ...folded(`run:${run[0]!.key}`, 'run', `${run.length} ${t.done}`, run, t.done), parent: n });
        else result.push(...run);
        run = [];
      };
      for (const k of kids) {
        if (k.status === t.done) run.push(k);
        else {
          end();
          result.push(k);
        }
      }
      end();
      return result;
    };
    const sets = leafSets(n, t);
    const inSet = (k: RoadmapNode) => (sets.get(k.type!)?.length ?? 0) >= 2 && sets.get(k.type!)!.includes(k);
    const result = runs(visible.filter((k) => !inSet(k)));
    for (const [type, leaves] of sets) {
      if (leaves.length < 2) continue;
      const kept = visible.filter((k) => leaves.includes(k));
      if (!kept.length) continue;
      // The label counts what the set holds now, so it agrees with its fraction under a filter.
      const openCount = kept.filter((k) => !t.closed(k.status)).length;
      result.push({ ...folded(leavesKey(n, type), 'leaves', `${capital(type)}s · ${kept.length} (${openCount} open)`, runs(kept), null, undefined, type), parent: n });
    }
    return result;
  };

  const out: RoadmapRow[] = [];
  const visit = (nodes: RoadmapNode[], depth: number) => {
    const visible = nodes.filter((n) => (n.kind === 'item' ? shown(n) : true));
    visible.forEach((n, i) => {
      // A run and a leaf set hold their children as arranged; only an item or a group orders and filters its own.
      const kids = n.kind === 'run' || n.kind === 'leaves' ? n.kids : n.container ? arrange(n) : [];
      if (n.kind !== 'item' && !kids.length && (view.filtering || view.hideDone)) return;
      const open = n.container && (view.filtering ? kids.length > 0 : expanded.has(n.key));
      out.push({ key: n.key, node: n, depth, pos: i + 1, size: visible.length, open, context: view.filtering && n.kind === 'item' && !view.matched.has(n.key), sectionStart: false, through: [], ends: [] });
      if (!open) return;
      if (kids.length) visit(kids, depth + 1);
      else if (!view.filtering) {
        out.push({ key: `${n.key}#note`, node: n, depth: depth + 1, pos: 1, size: 1, open: false, note: n.kids.length ? 'done' : 'empty', context: false, sectionStart: false, through: [], ends: [] });
      }
    });
  };
  visit([...order(model.open), ...model.groups], 0);
  markSections(out);
  return out;
}

// Which rows lie inside the section of an open row: the row starts it, its last descendant ends it.
function markSections(rows: RoadmapRow[]): void {
  const stack: number[] = [];
  rows.forEach((r, i) => {
    while (stack.length && stack[stack.length - 1]! >= r.depth) stack.pop();
    r.through = [...stack];
    if (r.open && rows[i + 1] && rows[i + 1]!.depth > r.depth) {
      r.sectionStart = true;
      stack.push(r.depth);
    }
  });
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    r.ends = r.through.filter((d) => !next || next.depth <= d);
  });
}

/** The node is done work, or a group or run of nothing but done work: its row recedes. */
export function isDone(n: RoadmapNode, workflow: Workflow): boolean {
  const closed = n.status !== null && workflow.status(n.status).archive;
  return closed || (n.kind === 'group' && n.total > 0 && n.done === n.total);
}

/** What the page needs to name things: the line type (rank 1) and the status that moves first. */
export function roadmapNames(workflow: Workflow): { line: string; active: string | null } {
  const t = traitsOf(workflow);
  return { line: t.lineName, active: t.active };
}
