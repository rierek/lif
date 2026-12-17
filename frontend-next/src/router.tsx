import { createRootRoute, createRoute, createRouter, lazyRouteComponent, redirect } from '@tanstack/react-router';
import { basepath } from '@/lib/paths';
import { Shell } from '@/components/shell/shell';
import { ItemsPage } from '@/routes/items';
import { parseSearch, stringifySearch, type ViewSearch } from '@/lib/view-url';

const rootRoute = createRootRoute({ component: Shell });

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

// The Trash page stays out of the first load.
const trashRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'trash',
  component: lazyRouteComponent(() => import('@/routes/trash'))
});

const routeTree = rootRoute.addChildren([indexRoute, itemsRoute, trashRoute]);

// basepath comes from document.baseURI, which lif-serve sets per request.
export const router = createRouter({ routeTree, basepath, parseSearch, stringifySearch });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
