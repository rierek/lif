import { createRootRoute, createRoute, createRouter, lazyRouteComponent, redirect } from '@tanstack/react-router';
import { basepath } from '@/lib/paths';
import { Root } from '@/routes/root';
import { ItemsPage } from '@/routes/items';
import { parseSearch, stringifySearch, type ViewSearch } from '@/lib/view-url';

const rootRoute = createRootRoute({ component: Root });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/items' });
  }
});
// The view state of the items page is the query string as the data-view codec writes it, plus `item`, the open drawer; see `lib/view-url.ts`.
const itemsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'items',
  component: ItemsPage,
  validateSearch: (search: Record<string, unknown>): ViewSearch => ({
    view: typeof search.view === 'string' && search.view !== '' ? search.view : undefined,
    item: typeof search.item === 'string' && search.item !== '' ? search.item : undefined
  })
});

// The roadmap loads on its first visit: it stays out of the first load of the items page.
const roadmapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'roadmap',
  component: lazyRouteComponent(() => import('@/routes/roadmap'), 'RoadmapPage'),
  validateSearch: (search: Record<string, unknown>): ViewSearch => ({
    view: typeof search.view === 'string' && search.view !== '' ? search.view : undefined,
    item: typeof search.item === 'string' && search.item !== '' ? search.item : undefined
  })
});

// Exported for the page stories, which build their own router on a memory history.
export const routeTree = rootRoute.addChildren([indexRoute, itemsRoute, roadmapRoute]);

// basepath comes from document.baseURI, which lif-serve sets per request.
export const router = createRouter({ routeTree, basepath, parseSearch, stringifySearch });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
