// Sample data of the draft stories about saved views (beans-m7h6; src/design/drafts/saved-views*). Deleted with them after the owner's pick.
import type { FacetChoice } from '@/components/data-view/data-view';
import type { ItemFilter, ItemRowFragment, WorkflowQuery } from '@/graphql/generated';
import { items, workflow as sampleWorkflow } from '@/testing/items';

/** The sample workflow plus the status "to-review". */
export const VIEW_WORKFLOW: WorkflowQuery = {
  ...sampleWorkflow,
  statuses: sampleWorkflow.statuses.flatMap((s) => (s.name === 'draft' ? [s, { ...s, name: 'to-review', color: 'blue', short: 'R' }] : [s]))
};

const sample = (id: string) => items.find((row) => row.id === id)!;
const leaf = (id: string, status: string, title: string, extra: Partial<ItemRowFragment> = {}): ItemRowFragment => ({
  ...sample('demo-t010'),
  id,
  slug: id.slice(5),
  etag: `etag-${id}`,
  status,
  title,
  type: 'task',
  priority: 'normal',
  tags: ['web'],
  parentId: 'demo-f004',
  blockingIds: [],
  blockedByIds: [],
  ...extra
});

/** 23 rows, so that the numbers of the sample views are true: Ready 12, In progress 4, To review 7. */
export const VIEW_ROWS: ItemRowFragment[] = [
  { ...sample('demo-m001'), status: 'in-progress' },
  { ...sample('demo-e002'), status: 'in-progress', blockedByIds: [] },
  { ...sample('demo-f004'), status: 'todo' },
  leaf('demo-v01', 'in-progress', 'Expand the drawer to the full width of the page', { priority: 'high' }),
  leaf('demo-v02', 'draft', 'Keep the scroll position when the drawer closes'),
  leaf('demo-v03', 'in-progress', 'The focus ring of a row has too little contrast on the dark theme', { type: 'bug', priority: 'critical' }),
  leaf('demo-v04', 'draft', 'Count the hits of a search in the toolbar'),
  leaf('demo-v05', 'to-review', 'Return focus to the row that opened the drawer', { priority: 'high', tags: ['web', 'a11y'] }),
  leaf('demo-v06', 'to-review', 'Group the facets by what they narrow'),
  leaf('demo-v07', 'to-review', 'Render the token table from the CSS custom properties', { tags: ['design'] }),
  leaf('demo-v08', 'to-review', 'A tag with a space in it breaks the filter chip', { type: 'bug', priority: 'high' }),
  leaf('demo-v09', 'to-review', 'Show the open item in the address'),
  leaf('demo-v10', 'to-review', 'Fold a section of the list with the keyboard', { tags: ['web', 'a11y'] }),
  leaf('demo-v11', 'to-review', 'Sort by two columns at once'),
  leaf('demo-v12', 'todo', 'Write the convention "Open an item from a list"'),
  leaf('demo-v13', 'todo', 'Keyboard shortcuts for the list', { priority: 'high' }),
  leaf('demo-v14', 'todo', 'The tooltip of a long title stays open after a click', { type: 'bug' }),
  leaf('demo-v15', 'todo', 'Remember the column widths'),
  leaf('demo-v16', 'todo', 'Collect every user-visible change since the last release', { priority: 'low' }),
  leaf('demo-v17', 'draft', 'Try a masonry layout for the list', { priority: 'low' }),
  leaf('demo-v18', 'draft', 'Release notes'),
  leaf('demo-v19', 'completed', 'The first page of the web interface'),
  leaf('demo-v20', 'completed', 'Search by title')
];

const LEAVES: Record<string, true> = { task: true, bug: true };
const has = (wanted: readonly string[] | null | undefined, values: readonly string[]) => !wanted?.length || values.some((v) => wanted.includes(v));
const lacks = (unwanted: readonly string[] | null | undefined, values: readonly string[]) => !values.some((v) => unwanted?.includes(v));

/** The part of the server filter the sample views and the toolbar use; the fake client knows search and Ready only. */
export function matches(row: ItemRowFragment, f: ItemFilter | undefined): boolean {
  if (!f) return true;
  return (
    (!f.search || row.title.toLowerCase().includes(f.search.toLowerCase())) &&
    (!f.ready || (LEAVES[row.type] && (row.status === 'todo' || row.status === 'to-review') && row.blockedByIds.length === 0)) &&
    has(f.status, [row.status]) &&
    lacks(f.excludeStatus, [row.status]) &&
    has(f.type, [row.type]) &&
    lacks(f.excludeType, [row.type]) &&
    has(f.priority, [row.priority]) &&
    lacks(f.excludePriority, [row.priority]) &&
    has(f.tags, row.tags) &&
    lacks(f.excludeTags, row.tags)
  );
}

export interface View {
  id: string;
  name: string;
  query: string;
}
/** The five views of the sheet: the four starters and one long name that finds nothing. */
const LONG_NAME = 'Release blockers of the web UI line';
export const SAMPLE_VIEWS: View[] = [
  { id: 'ready', name: 'Ready', query: 'ready=1' },
  { id: 'in-progress', name: 'In progress', query: 'f.status=in-progress' },
  { id: 'to-review', name: 'To review', query: 'f.status=to-review' },
  { id: 'roadmap', name: 'Roadmap', query: 'view=roadmap' },
  { id: 'release', name: LONG_NAME, query: 'f.priority=critical&f.tags=release-blocker' }
];

/** The filter a draft adds to the open view, so that it starts as changed. */
export const SAMPLE_CHANGE: Record<string, FacetChoice> = { priority: { include: ['high'], exclude: [] } };
