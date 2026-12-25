// The addresses of the page and what each shows.
import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router';
import { Layout } from './layout/layout.tsx';
import { GrindingPage } from './pages/grinding/grinding-page.tsx';

const rootRoute = createRootRoute({ component: Layout });
const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', beforeLoad: () => { throw redirect({ to: '/grinding' }); } });
const grindingRoute = createRoute({ getParentRoute: () => rootRoute, path: '/grinding', component: GrindingPage });
const grindingMobRoute = createRoute({ getParentRoute: () => grindingRoute, path: '/mob/$mobId' });
const grindingItemRoute = createRoute({ getParentRoute: () => grindingRoute, path: '/item/$itemId' });
/** Links to a mob or an item from before each tab had its own. */
const mobRoute = createRoute({ getParentRoute: () => rootRoute, path: '/mob/$mobId', beforeLoad: ({ params }) => { throw redirect({ to: '/grinding/mob/$mobId', params }); } });
const itemRoute = createRoute({ getParentRoute: () => rootRoute, path: '/item/$itemId', beforeLoad: ({ params }) => { throw redirect({ to: '/grinding/item/$itemId', params }); } });
/** Every other address. */
const unknownRoute = createRoute({ getParentRoute: () => rootRoute, path: '$', beforeLoad: () => { throw redirect({ to: '/' }); } });

const routeTree = rootRoute.addChildren([
  homeRoute,
  grindingRoute.addChildren([grindingMobRoute, grindingItemRoute]),
  mobRoute,
  itemRoute,
  unknownRoute,
]);
/** The board stays where it is when a panel opens or closes over it. Without this, the router scrolls to the top each time. */
const router = createRouter({ routeTree, scrollRestoration: () => false });

declare module '@tanstack/react-router' {
  /** Tells the library's links and hooks which addresses there are. */
  interface Register {
    router: typeof router;
  }
  /** What the page notes about an entry in the browser's history. */
  interface HistoryState {
    /** The name of the view that a panel was opened from, when the entry before this one shows it. */
    readonly backTo?: string;
  }
}

export { router };
