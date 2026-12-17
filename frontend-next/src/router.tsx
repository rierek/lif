import { createRootRoute, createRoute, createRouter, lazyRouteComponent, redirect } from '@tanstack/react-router';
import { basepath } from '@/lib/paths';
import { Shell } from '@/components/shell/shell';
import { ItemsPage } from '@/routes/items';

const rootRoute = createRootRoute({ component: Shell });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/items' });
  }
});
const itemsRoute = createRoute({ getParentRoute: () => rootRoute, path: 'items', component: ItemsPage });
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
export const router = createRouter({ routeTree, basepath });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
