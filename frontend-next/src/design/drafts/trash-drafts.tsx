import { createContext, use, useState, type ReactNode } from 'react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { ChevronDown, Flag, ListTodo, Trash2, Undo2, X } from 'lucide-react';
import { EMPTY_STATE } from '@/components/data-view/data-view';
import { ItemToolbar } from '@/components/find/item-toolbar';
import { findColumns } from '@/components/find/find-columns';
import { ItemList } from '@/components/item/item-list';
import { TypeGlyph } from '@/components/item/type-glyph';
import { AppSettingsMenu } from '@/components/shell/app-settings-menu';
import { NavigationColumn } from '@/components/shell/navigation-column';
import { NavigationList } from '@/components/shell/navigation-list';
import { PageHeader } from '@/components/shell/page-header';
import type { Destination } from '@/components/shell/destinations';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { GridCell, GridRow } from '@/components/ui/grid-row';
import { Icon } from '@/components/ui/icon';
import { MENU_SURFACE } from '@/components/ui/menu-surface';
import { Text } from '@/components/ui/text';
import { TreeGrid } from '@/components/ui/tree-grid';
import { cn } from '@/lib/utils';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';
import { EmptyTrashDialog } from './item-dialogs-drafts';

// Draft-only parts for the trash questions (beans-d3bc, package D): where the trash lives, and the message that follows a delete. The
// deleted items are samples; Restore and Empty trash change the story only.

export type TrashPlace = 'page' | 'view';
export type NoticeLook = 'toast' | 'bar';

const none = () => {};
const byId = (id: string) => items.find((row) => row.id === id)!;
/** The deleted items of the sample: each with how long ago it was deleted. */
const DELETED = [
  { row: byId('demo-t012'), when: '2 days ago' },
  { row: byId('demo-f011'), when: '3 days ago' },
  { row: byId('demo-t015'), when: 'last week' }
];

/** The one list of the trash: type, title, ID, when it was deleted and a Restore button on every line. */
function TrashList({ entries, onRestore }: { entries: typeof DELETED; onRestore: (id: string) => void }) {
  if (entries.length === 0) return <Text variant="description">The trash is empty.</Text>;
  return (
    <TreeGrid label="Deleted items">
      {entries.map(({ row, when }) => (
        <GridRow key={row.id} onOpen={none}>
          <GridCell width="glyph">
            <TypeGlyph type={row.type} />
          </GridCell>
          <GridCell width="fill" title={row.title}>
            {row.title}
          </GridCell>
          <GridCell width="id" title={row.id}>
            <Text variant="id">{row.id}</Text>
          </GridCell>
          <GridCell width="chips">
            <Text variant="meta">{when}</Text>
          </GridCell>
          <GridCell width="chips" ownsClicks>
            <Button appearance="outline" size="small" icon={Undo2} label={`Restore ${row.title}`} onClick={() => onRestore(row.id)}>
              Restore
            </Button>
          </GridCell>
        </GridRow>
      ))}
    </TreeGrid>
  );
}

const Page = createContext<ReactNode>(null);

/** The navigation needs a router: one root route that shows the story and a route for each place named. */
function Routed({ url, places, children }: { url: string; places: readonly string[]; children: ReactNode }) {
  const [router] = useState(() => {
    const root = createRootRoute({ component: () => use(Page) });
    return createRouter({
      routeTree: root.addChildren(places.map((path) => createRoute({ getParentRoute: () => root, path }))),
      history: createMemoryHistory({ initialEntries: [url] })
    });
  });
  return (
    <Page value={children}>
      <RouterProvider router={router} />
    </Page>
  );
}

const ITEMS_PLACE: Destination = { to: '/items', label: 'Items', glyph: ListTodo };
const TRASH_PLACE: Destination = { to: '/trash' as Destination['to'], label: 'Trash', glyph: Trash2 };

/** The navigation column as the app has it, with the places the draft names. */
function Navigation({ places }: { places: readonly Destination[] }) {
  return (
    <div className="shrink-0 border-r border-border bg-shell">
      <NavigationColumn collapsed={false} brand={<Text variant="heading" tone="brand">lif</Text>} foot={<AppSettingsMenu align="start" collapsed={false} />}>
        <NavigationList density="row" destinations={places} />
      </NavigationColumn>
    </div>
  );
}

const TRASH_NOTE = 'A deleted item waits here, with its attachments and links, until you restore it or empty the trash.';

/** The body of the trash: the one line that says what it is, and the list. */
function TrashBody({ entries, onRestore }: { entries: typeof DELETED; onRestore: (id: string) => void }) {
  return (
    <div className="grid gap-3">
      <Text variant="description">{TRASH_NOTE}</Text>
      <TrashList entries={entries} onRestore={onRestore} />
    </div>
  );
}

/** The view switch with Trash as a third view, drawn like the one of the toolbar. */
function ViewsWithTrash() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button icon={Trash2} label="View: Trash">
            Trash
            <Icon glyph={ChevronDown} size="small" />
          </Button>
        }
      />
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup label="View" value="trash" onValueChange={none}>
          <DropdownMenuRadioItem value="list" glyph={ListTodo}>
            List
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="roadmap" glyph={Flag}>
            Roadmap
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="trash" glyph={Trash2}>
            Trash
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const wf = buildWorkflow(workflow);
const columns = findColumns(wf, ['web', 'design']);

/**
 * The trash in one of its two places. `page`: an entry "Trash" in the navigation and a page of its own. `view`: no new entry; the view
 * switch of the Items page gets a third view, and the toolbar of the page stays. Restore and Empty trash work on the sample only.
 */
export function TrashStage({ place }: { place: TrashPlace }) {
  const [entries, setEntries] = useState(DELETED);
  const restore = (id: string) => setEntries((previous) => previous.filter(({ row }) => row.id !== id));
  const empty = (
    <EmptyTrashDialog count={entries.length} trigger={<Button appearance="outline" icon={Trash2} disabled={entries.length === 0}>Empty trash</Button>} />
  );
  return (
    <Routed url={place === 'page' ? '/trash' : '/items'} places={['/items', '/trash']}>
      <div className="flex h-[30rem] max-w-5xl overflow-hidden rounded-md border border-border bg-canvas">
        <Navigation places={place === 'page' ? [ITEMS_PLACE, TRASH_PLACE] : [ITEMS_PLACE]} />
        <main className="grid min-w-0 flex-1 content-start gap-4 overflow-y-auto p-4">
          {place === 'page' ? (
            <>
              <PageHeader title="Trash" actions={empty} />
              <TrashBody entries={entries} onRestore={restore} />
            </>
          ) : (
            <>
              <PageHeader title="Items" />
              <ItemToolbar state={EMPTY_STATE} onChange={none} columns={columns} rows={[]} total={entries.length} scopeLabel={undefined} defaultOrder={{ name: 'Default', note: '' }} error={undefined} views={<ViewsWithTrash />} />
              <div className="flex items-center justify-between gap-3">
                <Text variant="label">Trash ({entries.length})</Text>
                {empty}
              </div>
              <TrashBody entries={entries} onRestore={restore} />
            </>
          )}
        </main>
      </div>
    </Routed>
  );
}

/** The message after a delete: what happened and one way back, at the foot of the page in a corner, or as a bar above the list. */
function Notice({ look, title, onUndo, onDismiss }: { look: NoticeLook; title: string; onUndo: () => void; onDismiss: () => void }) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-center gap-3 px-3 py-2 text-sm text-text',
        look === 'toast' ? cn('absolute bottom-4 left-4 max-w-[calc(100%-2rem)]', MENU_SURFACE, 'p-3') : 'mb-3 rounded-md border border-border bg-inset'
      )}
    >
      <Text variant="body">Moved “{title}” to the trash.</Text>
      <Button appearance="link" size="small" icon={Undo2} onClick={onUndo}>
        Undo
      </Button>
      <Button appearance="ghost" size="small" icon={X} label="Dismiss" onClick={onDismiss} />
    </div>
  );
}

/** The items list after a delete, with the message in one of its two looks. Undo brings the item back and says so. */
export function UndoStage({ look }: { look: NoticeLook }) {
  const gone = byId('demo-t007');
  const rows = ['demo-f004', 'demo-t006', 'demo-t007', 'demo-b008'].map(byId);
  const [state, setState] = useState<'deleted' | 'restored' | 'closed'>('deleted');
  const shown = state === 'deleted' ? rows.filter((row) => row.id !== gone.id) : rows;
  return (
    <div className="relative h-72 max-w-3xl overflow-hidden rounded-md border border-border bg-canvas p-3">
      {state === 'deleted' && <Notice look={look} title={gone.title} onUndo={() => setState('restored')} onDismiss={() => setState('closed')} />}
      {state === 'restored' && <Text variant="body" role="status">Restored “{gone.title}”.</Text>}
      <ItemList label="Items" entries={shown.map((row) => ({ row }))} onOpen={none} />
    </div>
  );
}
