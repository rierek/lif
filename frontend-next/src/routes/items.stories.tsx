import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { items } from '@/testing/items';

// The withApp decorator (.storybook/preview.tsx) renders the real route, router and stores from `parameters.app`.
const meta = {
  title: 'Pages/Items',
  parameters: { app: { url: '/items', rows: items } }
} satisfies Meta;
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
  parameters: { app: { url: '/items?item=demo-f004' } },
  // The body comes from the fake's `ItemBody` answer; the check also holds the axe run back until the lazy drawer has drawn.
  play: async ({ canvas }) => {
    await canvas.findByText('one item');
  }
};

/** The drawer at full width. */
export const stateItemExpanded: Story = {
  parameters: { app: { url: '/items?item=demo-t007' } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Expand' }));
    await canvas.findByRole('button', { name: 'Collapse' });
    await canvas.findByText('Goal');
  }
};

/** A project without items. */
export const stateEmpty: Story = {
  parameters: { app: { rows: [] } }
};
