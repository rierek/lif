// Sample data for the page stories (see fake-client.ts). Fixed values only: no random numbers, no clock.
// This folder never ships: the bundle guard in vite.config.ts fails the build if a chunk holds a module of it.
import { CloseVerb, type ItemRowFragment, type WorkflowQuery, type WorkflowValueFragment } from '@/graphql/generated';

type Fixture = Partial<ItemRowFragment> & Pick<ItemRowFragment, 'id' | 'title'>;

let tick = 0;
/** A row with the defaults of a new item. The timestamps count up from one fixed day, so a sort by date has a stable order. */
function row(f: Fixture): ItemRowFragment {
  tick++;
  const stamp = `2026-11-${String(1 + tick).padStart(2, '0')}T09:00:00Z`;
  return {
    slug: f.id.replace(/^demo-/, ''),
    status: 'todo',
    type: 'task',
    priority: 'normal',
    tags: [],
    createdAt: stamp,
    updatedAt: stamp,
    order: `a${tick}`,
    etag: `etag-${f.id}`,
    parentId: null,
    blockingIds: [],
    blockedByIds: [],
    archived: false,
    ...f
  };
}

/** 16 rows over four levels: milestone, epic, feature, task. Two blocked/blocking pairs, one orphan milestone, long titles. */
export const items: ItemRowFragment[] = [
  row({ id: 'demo-m001', type: 'milestone', status: 'in-progress', priority: 'high', title: 'Release 0.22: the web interface reaches the terminal interface', tags: ['release'] }),
  row({ id: 'demo-e002', type: 'epic', status: 'in-progress', priority: 'high', parentId: 'demo-m001', title: 'Items page', tags: ['web'], blockedByIds: ['demo-t010'] }),
  row({ id: 'demo-e003', type: 'epic', parentId: 'demo-m001', title: 'Design foundations: tokens, a component catalogue and page stories with sample data for the web interface', tags: ['web', 'design'] }),
  row({ id: 'demo-f004', type: 'feature', status: 'in-progress', parentId: 'demo-e002', title: 'Item drawer', tags: ['web'] }),
  row({ id: 'demo-f005', type: 'feature', parentId: 'demo-e002', title: 'Search and facets', tags: ['web'] }),
  row({ id: 'demo-t006', status: 'completed', parentId: 'demo-f004', title: 'Return focus to the row that opened the drawer', tags: ['web', 'a11y'] }),
  row({ id: 'demo-t007', status: 'in-progress', priority: 'high', parentId: 'demo-f004', title: 'Expand the drawer to the full width of the page', blockingIds: ['demo-t013'], tags: ['web'] }),
  row({ id: 'demo-b008', type: 'bug', priority: 'critical', parentId: 'demo-f004', title: 'The focus ring of a row has too little contrast on the dark theme', tags: ['web', 'a11y'] }),
  row({ id: 'demo-t009', status: 'draft', priority: 'low', parentId: 'demo-e003', title: 'Write the convention "Open an item from a list"', blockedByIds: ['demo-t010'] }),
  row({ id: 'demo-t010', parentId: 'demo-e003', title: 'Render the token table from the CSS custom properties', blockingIds: ['demo-t009', 'demo-e002'], tags: ['design'] }),
  row({ id: 'demo-f011', type: 'feature', status: 'draft', priority: 'deferred', parentId: 'demo-e002', title: 'Keyboard shortcuts for the list' }),
  row({ id: 'demo-t012', status: 'scrapped', priority: 'low', parentId: 'demo-f011', title: 'Try a masonry layout for the list' }),
  row({ id: 'demo-t013', parentId: 'demo-f005', title: 'Group the facets by what they narrow', blockedByIds: ['demo-t007'] }),
  row({ id: 'demo-e014', type: 'epic', status: 'draft', parentId: 'demo-m001', title: 'Release notes' }),
  row({
    id: 'demo-t015',
    parentId: 'demo-e014',
    title: 'Collect every user-visible change since the last release, check each one against the pull request that made it, and group the result by area'
  }),
  row({ id: 'demo-m016', type: 'milestone', status: 'draft', priority: 'low', title: 'Backlog' })
];

/** Open elements without rows: one with nothing in it (x002), one whose items are all archived (x003) and a finished one (x004). */
export const emptyElements: ItemRowFragment[] = [
  row({ id: 'demo-x001', type: 'milestone', status: 'in-progress', title: 'Design system' }),
  row({ id: 'demo-x002', type: 'epic', parentId: 'demo-x001', title: 'Foundations' }),
  row({ id: 'demo-x003', type: 'epic', parentId: 'demo-x001', title: 'Components' }),
  row({ id: 'demo-x004', type: 'epic', status: 'completed', parentId: 'demo-x001', title: 'Naming' })
];

const lead = (id: string, text: string) => `${text}\n\nSee [the design notes](https://example.com/notes/${id}).`;

/** Markdown bodies of some rows; a row without an entry has an empty body. */
export const bodies: Record<string, string> = {
  'demo-m001': lead('m001', 'The web interface does what the terminal interface does for reading and finding items.'),
  'demo-f004': [
    '# Item drawer',
    '',
    'The drawer shows **one item** beside the list. It has three parts:',
    '',
    '- the header with the title and the status',
    '- the body, rendered from Markdown',
    '- the links to blocking and blocked items',
    '',
    '> [!NOTE]',
    '> The drawer opens through the URL, so a link to it works after a reload.',
    '',
    '| Key | Action |',
    '| --- | --- |',
    '| `Esc` | Close the drawer |',
    '| `Enter` | Open the item under focus |'
  ].join('\n'),
  'demo-t007': [
    '## Goal',
    '',
    'The expanded drawer holds a main column and a side column.',
    '',
    '- [x] Decide the width',
    '- [ ] Move the side column below the body on a narrow screen',
    '- [ ] Keep the focus on the expand button',
    '',
    '```ts',
    "const width = expanded ? '76rem' : '32rem';",
    '```'
  ].join('\n'),
  'demo-b008': ['The ring is `1.2:1` against the row background in the dark theme.', '', '1. Open the list in the dark theme.', '2. Move focus to a row with the keyboard.', '3. Measure the ring.'].join('\n'),
  'demo-t015': lead('t015', 'A long title and a short body: the title wraps, the body does not.')
};

const value = (name: string, color: string, extra: Partial<WorkflowValueFragment> = {}): WorkflowValueFragment => ({
  name,
  color,
  archive: null,
  started: false,
  short: name.charAt(0).toUpperCase(),
  symbol: null,
  description: null,
  rank: null,
  emphasis: null,
  roadmap: null,
  allowedParents: null,
  childTypes: null,
  closedBy: null,
  ...extra
});

/** The built-in workflow of a new project (pkg/config/config.go). */
export const workflow: WorkflowQuery = {
  statuses: [
    value('in-progress', 'peach', { started: true }),
    value('todo', 'green'),
    value('draft', 'overlay2'),
    value('completed', 'overlay1', { archive: true, closedBy: CloseVerb.Complete }),
    value('scrapped', 'surface2', { archive: true, closedBy: CloseVerb.Scrap })
  ],
  types: [
    value('milestone', 'mauve', { rank: 1, emphasis: true, allowedParents: [], childTypes: ['epic', 'feature', 'bug', 'task'] }),
    value('epic', 'blue', { rank: 2, emphasis: true, allowedParents: ['milestone'], childTypes: ['feature', 'bug', 'task'] }),
    value('feature', 'sapphire', { rank: 3, allowedParents: ['milestone', 'epic'], childTypes: ['bug', 'task'] }),
    value('bug', 'maroon', { rank: 4, allowedParents: ['milestone', 'epic', 'feature'], childTypes: [] }),
    value('task', '', { rank: 4, allowedParents: ['milestone', 'epic', 'feature'], childTypes: [] })
  ],
  priorities: [
    value('critical', 'red', { symbol: '‼', description: 'Urgent, blocking work. When possible, address immediately' }),
    value('high', 'yellow', { symbol: '!', description: 'Important, should be done before normal work' }),
    value('normal', '', { description: 'Standard priority' }),
    value('low', 'overlay0', { symbol: '↓', description: 'Less important, can be delayed' }),
    value('deferred', 'overlay0', { symbol: '→', description: 'Explicitly pushed back, avoid doing unless necessary' })
  ],
  createDefaults: { status: 'todo', type: 'task', priority: 'normal' }
};

/** A type a project adds itself: lif has no glyph for its name, so it shows the neutral fallback in its colour. */
export const customType = value('research', 'teal', { rank: 4, allowedParents: ['milestone', 'epic', 'feature'], childTypes: [] });

const archive = new Set(workflow.statuses.filter((status) => status.archive).map((status) => status.name));

export interface TreeEntry {
  row: ItemRowFragment;
  depth: number;
  /** Children done over all children; set for a container only. */
  progress?: { completed: number; total: number; percent: number };
}

function flatten(parentId: string | null, depth: number): TreeEntry[] {
  return items
    .filter((item) => item.parentId === parentId)
    .flatMap((row) => {
      const children = items.filter((item) => item.parentId === row.id);
      const completed = children.filter((child) => archive.has(child.status)).length;
      const progress = children.length ? { completed, total: children.length, percent: Math.floor((completed * 100) / children.length) } : undefined;
      return [{ row, depth, progress }, ...flatten(row.id, depth + 1)];
    });
}

/** The sample items in tree order, each with its depth and, for a container, the progress of its children. */
export const tree: TreeEntry[] = flatten(null, 0);
