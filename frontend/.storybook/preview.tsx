import type { Finding } from '@/lib/problems';
import { DocsContainer } from '@storybook/addon-docs/blocks';
import type { Decorator, Preview } from '@storybook/react-vite';
import type { AnyRoute } from '@tanstack/react-router';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { GLOBALS_UPDATED } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';
import { configure } from 'storybook/test';
import { themes } from 'storybook/theming';
import { Provider } from 'urql';
import { DESTINATIONS } from '@/components/shell/destinations';
import { THEME } from '@/components/shell/theme';
import type { ItemRowFragment } from '@/graphql/generated';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { parseSearch, stringifySearch } from '@/lib/view-url';
import { VIEWPORTS } from '@/lib/breakpoints';
import { NAVIGATION_KEY } from '@/lib/use-navigation-collapsed';
import { startWorkflowStore } from '@/lib/workflow';
import { reset, setFindings } from '@/testing/fake-client';
import { setIntegrity } from '@/lib/integrity-store';
import { items } from '@/testing/items';
import { MdxCode } from './mermaid-docs';
import './storybook.css';

// The code of a menu loads with its first use, which takes more than the default second while the whole set runs.
configure({ asyncUtilTimeout: 10000 });

const root = document.documentElement;
// First paint: the URL carries the theme global (`globals=theme:dark`). After that the `.dark` class on <html> holds the theme; it survives the remount of a docs page.
root.classList.toggle('dark', new URLSearchParams(location.search).get('globals')?.split(';').includes('theme:dark') ?? false);

// Decorators do not run for MDX-only pages, so this container follows the theme global there.
const ThemedDocsContainer: typeof DocsContainer = ({ children, context }) => {
  const [dark, setDark] = useState(() => root.classList.contains('dark'));
  useEffect(() => {
    const channel = addons.getChannel();
    const onGlobals = ({ globals }: { globals: { theme?: string } }) => setDark(globals.theme === 'dark');
    channel.on(GLOBALS_UPDATED, onGlobals);
    return () => channel.off(GLOBALS_UPDATED, onGlobals);
  }, []);
  root.classList.toggle('dark', dark);
  return (
    <DocsContainer context={context} theme={dark ? themes.dark : themes.light}>
      {children}
    </DocsContainer>
  );
};

const withTheme: Decorator = (Story, context) => {
  root.classList.toggle('dark', context.globals.theme === 'dark');
  return <Story />;
};

/** What a Pages story sets in `parameters.app`: the URL the router starts on and the rows the fake server holds. */
interface AppParameters {
  url: string;
  rows?: readonly ItemRowFragment[];
  findings?: readonly Finding[];
}

/** The real router on the route tree, with the client; only `@/lib/client` is the fake (main.ts). */
function App({ url, routeTree }: { url: string; routeTree: AnyRoute }) {
  const [router] = useState(() => createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }), parseSearch, stringifySearch }));
  return (
    <Provider value={client}>
      <RouterProvider router={router} />
    </Provider>
  );
}

// The story reaches the route through a context, so a change of its args re-renders it inside the router.
const StoryContext = createContext<ReactNode>(null);
const StoryRoute = () => use(StoryContext);

/** A part with links (the navigation) as the root route of a router at `url`, with a route per destination, so the current link is marked. */
function InRouter({ url, children }: { url: string; children: ReactNode }) {
  const [router] = useState(() => {
    const top = createRootRoute({ component: StoryRoute });
    const routeTree = top.addChildren(DESTINATIONS.map((d) => createRoute({ getParentRoute: () => top, path: d.to })));
    return createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  });
  return (
    <StoryContext value={children}>
      <RouterProvider router={router} />
    </StoryContext>
  );
}

// A Pages story is the app at a URL: `parameters.app` instead of story-local routers, providers or decorators.
// A part with links sets `parameters.router` (`{ url }`) and runs inside a router of its own.
const withApp: Decorator = (Story, { parameters, loaded }) => {
  const app = parameters.app as AppParameters | undefined;
  const router = parameters.router as { url: string } | undefined;
  if (app) return <App key={app.url} url={app.url} routeTree={loaded.routeTree as AnyRoute} />;
  return router ? (
    <InRouter key={router.url} url={router.url}>
      <Story />
    </InRouter>
  ) : (
    <Story />
  );
};

const preview: Preview = {
  decorators: [withTheme, withApp],
  // The stores are module-level singletons: a Pages story resets the rows and starts them again, as main.tsx does.
  beforeEach: async ({ parameters, globals }) => {
    // Every story starts without a stored navigation choice, so the width decides (src/lib/use-navigation-collapsed.ts).
    localStorage.removeItem(NAVIGATION_KEY);
    const app = parameters.app as AppParameters | undefined;
    if (!app) return;
    // The route loads the side sheet, the action flow (Complete, Scrap, Delete) and the Trash page lazily; fetching them here keeps the first cold transform of the dev server out of the play functions.
    await import('@/routes/item-details');
    await import('@/routes/item-action-flow');
    await import('@/routes/trash');
    // The shell applies the stored theme choice to <html> and would undo the theme global of Storybook.
    localStorage.setItem(THEME.storageKey, globals.theme);
    reset(app.rows ?? items);
    setFindings(app.findings ?? []);
    setIntegrity({});
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => {
      stops.forEach((stop) => stop());
      localStorage.removeItem(THEME.storageKey);
    };
  },
  // The atoms read status and type colours from the workflow store; `client` is the fake (main.ts).
  // A Pages story also loads the route tree; the other stories never load the app's routes.
  loaders: [
    async ({ parameters }) => {
      await startWorkflowStore(client);
      return parameters.app ? { routeTree: (await import('@/router')).routeTree } : {};
    }
  ],
  // The story tests run once per theme: vitest.config.ts sets STORYBOOK_THEME for each project.
  initialGlobals: { theme: import.meta.env.STORYBOOK_THEME === 'dark' ? 'dark' : 'light' },
  globalTypes: {
    theme: {
      description: 'Theme',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' }
        ],
        dynamicTitle: true
      }
    }
  },
  parameters: {
    layout: 'fullscreen',
    // The viewport tool offers Phone, Tablet and Desktop (the app's breakpoints); no default, so story tests keep their width.
    viewport: { options: VIEWPORTS },
    // A ```mermaid fence in an MDX page draws as a diagram (the generated Composition sections).
    docs: { container: ThemedDocsContainer, components: { code: MdxCode } },
    // Storybook reads storySort statically, so the order is a literal. The conformance gate reads this list: the
    // Register first, then the areas; in each level area its Overview comes first.
    options: {
      storySort: {
        order: [
          'Register',
          'Foundations',
          ['Overview', '*'],
          'Layouts',
          ['Overview', '*'],
          'Atoms',
          ['Overview', '*'],
          'Molecules',
          ['Overview', '*'],
          'Organisms',
          ['Overview', '*'],
          'Pages',
          ['Overview', '*'],
          'Conventions',
          ['Overview', '*'],
          'Lab',
          'Drafts'
        ]
      }
    },
    // An axe violation fails the story in the test run.
    a11y: { test: 'error' }
  }
};

export default preview;
