import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';
import { Provider } from 'urql';
import type { ItemRowFragment } from '@/graphql/generated';
import { THEME } from '@/components/shell/theme';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { parseSearch, stringifySearch } from '@/lib/view-url';
import { routeTree } from '@/router';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';

interface ItemsRouteProps {
  /** The URL the router starts on. The open drawer is the `item` parameter. */
  url: string;
  /** The rows the fake server holds. */
  rows: readonly ItemRowFragment[];
}

/** The real route, router and stores; only `@/lib/client` is the fake (.storybook/main.ts). */
function ItemsRoute({ url }: ItemsRouteProps) {
  const [router] = useState(() => createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }), parseSearch, stringifySearch }));
  return (
    <Provider value={client}>
      <RouterProvider router={router} />
    </Provider>
  );
}

// The stores are module-level singletons: each story resets the rows and starts them again, as main.tsx does.
const meta = {
  title: 'Pages/Items',
  component: ItemsRoute,
  args: { url: '/items', rows: items },
  beforeEach: async ({ args, globals }) => {
    // The route loads the side sheet lazily; fetching it here keeps the first cold transform of the dev server out of the play functions.
    await import('@/routes/item-details');
    // The shell applies the stored theme choice to <html> and would undo the theme global of Storybook.
    localStorage.setItem(THEME.storageKey, globals.theme);
    reset(args.rows);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => {
      stops.forEach((stop) => stop());
      localStorage.removeItem(THEME.storageKey);
    };
  }
} satisfies Meta<typeof ItemsRoute>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The list with every row of the sample data. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    // The table draws only the rows in view, so the count comes from the page's own result line; the drawn titles must be fixture titles.
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="result"]')).toHaveTextContent(`${items.length} items`));
    const titles = [...canvasElement.querySelectorAll('[data-testid="title"]')].map((el) => el.textContent);
    expect(titles.length).toBeGreaterThan(0);
    for (const title of titles) expect(items.map((i) => i.title)).toContain(title);
  }
};

/** The drawer is open: the URL parameter `item` names the row. */
export const stateItemPreview: Story = {
  args: { url: '/items?item=demo-f004' },
  // The body comes from the fake's `ItemBody` answer; the check also holds the axe run back until the lazy drawer has drawn.
  play: async ({ canvas }) => {
    await canvas.findByText('one item');
  }
};

/** The drawer at full width. */
export const stateItemExpanded: Story = {
  args: { url: '/items?item=demo-t007' },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Expand' }));
    await canvas.findByRole('button', { name: 'Collapse' });
    await canvas.findByText('Goal');
  }
};

/** A project without items. */
export const stateEmpty: Story = {
  args: { rows: [] }
};
