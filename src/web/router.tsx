// The addresses of the page and what each shows. What an address means when the page starts is decided in links.ts.
import { createRootRouteWithContext, createRoute, createRouter, redirect } from '@tanstack/react-router';
import { Layout } from './layout/layout.tsx';
import { TabPage } from './pages/tab-page.tsx';
import { createMemoryStorage } from './providers/storage.ts';
import type { PageStorage } from './providers/storage.ts';
import { isTab, readLastTab, saveLastTab } from './tabs.ts';

/** What the addresses and the header know about the browser. */
interface RouterContext {
  readonly storage: PageStorage;
  /** Whether the tabs that are still in the works are open. */
  readonly isBeta: boolean;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({ component: Layout });
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: ({ context }) => { throw redirect({ to: '/$tab', params: { tab: readLastTab(context.storage) }, replace: true }); },
});
const tabRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/$tab',
  component: TabPage,
  beforeLoad: ({ params: { tab }, context }) => {
    if (!isTab(tab)) throw redirect({ to: '/', replace: true });
    saveLastTab(context.storage, tab);
  },
});
/** A gathering loop or a dungeon, by its name. */
const nameRoute = createRoute({ getParentRoute: () => tabRoute, path: '/$name' });
const mobRoute = createRoute({ getParentRoute: () => tabRoute, path: '/mob/$mobId' });
const itemRoute = createRoute({ getParentRoute: () => tabRoute, path: '/item/$itemId' });

const routeTree = rootRoute.addChildren([homeRoute, tabRoute.addChildren([nameRoute, mobRoute, itemRoute])]);
/** The board stays where it is when a panel opens or closes over it. Without this, the router scrolls to the top each time. */
const router = createRouter({ routeTree, scrollRestoration: () => false, context: { storage: createMemoryStorage(), isBeta: false } });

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
