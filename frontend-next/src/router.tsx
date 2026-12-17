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
// The view state of the items page is the query string as the data-view codec writes it; see `lib/view-url.ts`.
const itemsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'items',
  component: ItemsPage,
  validateSearch: (search: Record<string, unknown>): ViewSearch => ({ view: typeof search.view === 'string' && search.view !== '' ? search.view : undefined })
});
// The drawer and the detail pane stay out of the first load.
const itemRoute = createRoute({
  getParentRoute: () => itemsRoute,
  path: '$id',
  component: lazyRouteComponent(() => import('@/routes/item-drawer'), 'ItemDrawer')
});
const detailsRoute = createRoute({
  getParentRoute: () => itemRoute,
  path: 'details',
  component: lazyRouteComponent(() => import('@/routes/item-details'), 'ItemDetails')
});

const routeTree = rootRoute.addChildren([indexRoute, itemsRoute.addChildren([itemRoute.addChildren([detailsRoute])])]);

// basepath comes from document.baseURI, which lif-serve sets per request.
export const router = createRouter({ routeTree, basepath, parseSearch, stringifySearch });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
