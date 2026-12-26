import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router';
import { lazyPart } from '@/lib/lazy-part';
import { basepath } from '@/lib/paths';
import { Root } from '@/routes/root';
import { ItemsPage } from '@/routes/items';
import { parseSearch, roadmapRedirect, stringifySearch, type ViewSearch } from '@/lib/view-url';

const rootRoute = createRootRoute({ component: Root });

const validateSearch = (search: Record<string, unknown>): ViewSearch => ({
  view: typeof search.view === 'string' && search.view !== '' ? search.view : undefined,
  item: Array.isArray(search.item) && search.item.length > 0 ? search.item.filter((id): id is string => typeof id === 'string' && id !== '') : undefined,
  // As `parseSearch` wrote them.
  new: search.new as ViewSearch['new'],
  parent: search.parent as ViewSearch['parent']
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  // The home page is a saved view, when one is set, else Start. Not a static import: the views come with their own chunk, after the
  // first paint. Start's chunk loads meanwhile; a failure is the page's to say.
  validateSearch,
  // The home view carries the drawer of an old `/?item=<id>` link: Start and a saved view are both the items page.
  beforeLoad: async ({ search: { item } }) => {
    void import('@/routes/start-view').catch(() => {});
    const home = await import('@/components/saved-views').then(
      (m) => m.homeSearch(),
      () => null
    );
    throw redirect(home ? { to: '/items', search: { ...home, item }, replace: true } : { to: '/start', search: { item }, replace: true });
  }
});
// The view state of the items page is the query string as the data-view codec writes it, plus `item` (the open drawer) and `new` (the form
// of a new item); see `lib/view-url.ts`.
const itemsRoute = createRoute({ getParentRoute: () => rootRoute, path: 'items', component: ItemsPage, validateSearch });

// Start is the items page with another body too.
const startRoute = createRoute({ getParentRoute: () => rootRoute, path: 'start', component: ItemsPage, validateSearch });

// The Archive view is the items page with another body, as Waves is: drawer, dialogs, palette and Back come with it.
const archiveRoute = createRoute({ getParentRoute: () => rootRoute, path: 'archive', component: ItemsPage, validateSearch });

// The Problems page is the items page with another body too: a finding's title opens the drawer beside it.
const problemsRoute = createRoute({ getParentRoute: () => rootRoute, path: 'problems', component: ItemsPage, validateSearch });

// The trash page loads on first use: it brings the write documents with it. A plain `lazyPart` is enough (the route's own loader costs 0.5 KB).
const trashRoute = createRoute({ getParentRoute: () => rootRoute, path: 'trash', component: lazyPart(() => import('@/routes/trash').then((m) => m.TrashPage)) });

// The Devices page loads on first use: the pairing and the requests of the device list are not part of the first load.
const devicesRoute = createRoute({ getParentRoute: () => rootRoute, path: 'devices', component: lazyPart(() => import('@/routes/devices').then((m) => m.DevicesPage)) });

// The Roadmap is a view of the items page; an old `/roadmap` link lands there with its search keys.
const roadmapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'roadmap',
  validateSearch,
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/items', search: roadmapRedirect(search), replace: true });
  }
});

// The addresses of the web UI up to 0.23. `?item=<id>` is the one search key it documented; the rest is dropped.
const oldRoute = <TPath extends string>(path: TPath, to: '/items' | '/start', view?: string) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path,
    validateSearch,
    beforeLoad: ({ search: { item } }) => {
      throw redirect({ to, search: { view, item }, replace: true });
    }
  });
const oldRoutes = [oldRoute('planning', '/items'), oldRoute('planning/board', '/items', 'view=board'), oldRoute('workspace/$itemId', '/start')] as const;

// Exported for the page stories, which build their own router on a memory history.
export const routeTree = rootRoute.addChildren([indexRoute, startRoute, itemsRoute, archiveRoute, problemsRoute, trashRoute, roadmapRoute, devicesRoute, ...oldRoutes]);

// basepath comes from document.baseURI, which lif-serve sets per request.
export const router = createRouter({ routeTree, basepath, parseSearch, stringifySearch });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
