// Waves boards for the stories and the fake client: a small copy of the layout rules of the server (pkg/waves/layout.go), so a
// story needs only rows. This folder never ships.
import type { ItemRowFragment } from '@/graphql/generated';
import type { Board, WaveEdge } from '@/lib/waves';

/** Items on a critical path, by board root; the fake server does not work it out. */
const CRITICAL: ReadonlySet<string> = new Set(['demo-f004', 'demo-f005', 'demo-w01', 'demo-w02', 'demo-w04', 'demo-w05']);

/** The board of the direct children of `root` among `rows`, as `waves(id:)` answers it. */
export function boardOf(rows: readonly ItemRowFragment[], root: string, critical: ReadonlySet<string> = CRITICAL): Board {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const cards = rows
    .filter((row) => row.parentId === root && row.status !== 'scrapped')
    .sort((a, b) => Number(!a.order) - Number(!b.order) || (a.order ?? '').localeCompare(b.order ?? '') || a.id.localeCompare(b.id));
  const on = new Set(cards.map((row) => row.id));
  const cardOf = (id: string): string | null => {
    for (let row = byId.get(id); row; row = row.parentId ? byId.get(row.parentId) : undefined) if (on.has(row.id)) return row.id;
    return null;
  };

  const edges = new Map<string, WaveEdge>();
  for (const row of rows) {
    for (const [from, to] of [...row.blockedByIds.map((id) => [id, row.id]), ...row.blockingIds.map((id) => [row.id, id])]) {
      const a = cardOf(from!);
      const b = cardOf(to!);
      if (!a || !b || a === b) continue;
      const lifted = a !== from || b !== to;
      const seen = edges.get(`${a}>${b}`);
      if (seen) seen.lifted &&= lifted;
      else edges.set(`${a}>${b}`, { from: a, to: b, hidden: false, lifted, critical: critical.has(a) && critical.has(b) });
    }
  }
  const list = [...edges.values()];

  const column = new Map<string, number>();
  const visiting = new Set<string>();
  const columnOf = (id: string): number => {
    const known = column.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return -1;
    visiting.add(id);
    const at = Math.max(0, ...list.filter((edge) => edge.to === id).map((edge) => columnOf(edge.from) + 1));
    column.set(id, at);
    return at;
  };
  for (const row of cards) columnOf(row.id);
  const loose = cards.filter((row) => !row.order && !list.some((edge) => edge.from === row.id || edge.to === row.id));
  if (loose.length > 0) {
    for (const row of cards) column.set(row.id, column.get(row.id)! + 1);
    for (const row of loose) column.set(row.id, 0);
  }

  // Hidden: it does not run to the right (a loop), or a longer way says the same (redundant).
  const reaches = (from: string, to: string, skip: WaveEdge): boolean =>
    list.some((edge) => edge !== skip && edge.from === from && column.get(edge.to)! > column.get(from)! && (edge.to === to || reaches(edge.to, to, skip)));
  for (const edge of list) edge.hidden = column.get(edge.to)! <= column.get(edge.from)! || reaches(edge.from, edge.to, edge);

  const place = new Map<string, number>();
  const taken = new Set<string>();
  for (const row of [...cards].sort((a, b) => column.get(a.id)! - column.get(b.id)!)) {
    const before = list.find((edge) => !edge.hidden && edge.to === row.id);
    let at = before ? place.get(before.from)! : 0;
    while (taken.has(`${column.get(row.id)}:${at}`)) at++;
    taken.add(`${column.get(row.id)}:${at}`);
    place.set(row.id, at);
  }

  return {
    nodes: cards
      .map((item) => ({ item, column: column.get(item.id)!, row: place.get(item.id)!, critical: critical.has(item.id) }))
      .sort((a, b) => a.column - b.column || a.row - b.row),
    edges: list
  };
}

/**
 * For stories with the board: the accessible name of a card is "<id>: <title> (<status>)" and its marks, as the build contract of
 * beans-hr5l sets it, while the card shows ID, status, title in that order. Axe wants the shown text in one piece, so its rule
 * leaves out the cards, and only them.
 */
export const CARD_NAME_A11Y = { test: 'error', config: { rules: [{ id: 'label-content-name-mismatch', selector: '*:not([data-wave-card])' }] } };

type Fixture = Partial<ItemRowFragment> & Pick<ItemRowFragment, 'id' | 'title'>;

const row = (f: Fixture): ItemRowFragment => ({
  slug: f.id.replace(/^demo-/, ''),
  status: 'todo',
  type: 'task',
  priority: 'normal',
  tags: [],
  createdAt: '2026-12-01T09:00:00Z',
  updatedAt: '2026-12-01T09:00:00Z',
  order: f.id,
  etag: `etag-${f.id}`,
  archived: false,
  parentId: 'demo-w00',
  blockingIds: [],
  blockedByIds: [],
  ...f
});

/** A spring fair: four waves, a redundant link (w01 to w04) and one item nothing waits for. */
export const fair: ItemRowFragment[] = [
  row({ id: 'demo-w00', type: 'feature', status: 'in-progress', parentId: null, title: 'Spring fair' }),
  row({ id: 'demo-w01', status: 'completed', title: 'Book the town hall' }),
  row({ id: 'demo-w02', status: 'in-progress', title: 'Sign up the food stalls', blockedByIds: ['demo-w01'] }),
  row({ id: 'demo-w03', title: 'Order chairs and tables', blockedByIds: ['demo-w01'] }),
  row({ id: 'demo-w04', title: 'Draw the floor plan with every stall, the stage and the two exits', blockedByIds: ['demo-w02', 'demo-w01'] }),
  row({ id: 'demo-w05', title: 'Send the invitations', blockedByIds: ['demo-w04'] }),
  row({ id: 'demo-w06', type: 'bug', status: 'draft', order: '', title: 'Fix the broken sign at the gate' })
];
export const FAIR = 'demo-w00';

/** `count` cards under `demo-big` in ten columns, each waiting for one or two of the column before. */
export function manyCards(count = 300): ItemRowFragment[] {
  const id = (at: number) => `demo-b${String(at).padStart(3, '0')}`;
  const tall = Math.ceil(count / 10);
  return [
    row({ id: 'demo-big', type: 'epic', parentId: null, title: 'A very large plan' }),
    ...Array.from({ length: count }, (_, at) => {
      const before = at - tall;
      const blockedByIds = before < 0 ? [] : [id(before), ...(at % 3 === 0 && before % tall < tall - 1 ? [id(before + 1)] : [])];
      return row({ id: id(at), parentId: 'demo-big', title: `Step ${at + 1} of the very large plan`, blockedByIds });
    })
  ];
}
