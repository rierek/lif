import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { items, workflow } from '@/testing/items';

// Every item closed: the first archive status of the sample workflow is done work, the closed ones keep theirs.
const archive = workflow.statuses.filter((s) => s.archive).map((s) => s.name);
const allDone = items.map((row) => ({ ...row, status: archive.includes(row.status) ? row.status : archive[0]! }));

// The withApp decorator (.storybook/preview.tsx) renders the real route, router and stores from `parameters.app`.
const meta = {
  title: 'Pages/Roadmap',
  parameters: { app: { url: '/roadmap', rows: items } }
} satisfies Meta;
// The route loads lazily: the first story to show it waits for its chunk.
const LAZY = { timeout: 10000 };

export default meta;

type Story = StoryObj<typeof meta>;

/** The sample lines as a tree: the active line open, the line picker on it, the summary of done work below. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const grid = await canvas.findByRole('treegrid', { name: 'Roadmap' }, LAZY);
    await waitFor(() => expect(within(grid).getAllByTestId('item-row').length).toBeGreaterThan(2));
    await expect(canvas.getByRole('heading', { level: 1, name: 'Roadmap' })).toBeInTheDocument();
    await expect(canvas.getByTestId('roadmap-summary')).toHaveTextContent(/of \d+ items done/);
  }
};

/** The same items as the table of the items page (`layout=list`). */
export const varList: Story = {
  parameters: { app: { url: '/roadmap?layout=list' } },
  play: async ({ canvas }) => {
    await canvas.findByRole('grid', { name: 'Items' }, LAZY);
  }
};

/** An empty project: how to create the first line. */
export const stateEmpty: Story = {
  parameters: { app: { url: '/roadmap', rows: [] } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId('roadmap-empty', {}, LAZY)).toHaveTextContent('lif create');
  }
};

/** Every line done: a line says so, and the closed group lists the lines. */
export const stateAllDone: Story = {
  parameters: { app: { url: '/roadmap', rows: allDone } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId('all-done', {}, LAZY)).toHaveTextContent('Everything is done');
  }
};

/** Done work hidden and nothing left: the way back to it. */
export const stateHideDone: Story = {
  parameters: { app: { url: '/roadmap?hidedone=1', rows: allDone } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Show done items' }, LAZY));
    await canvas.findByRole('treegrid', { name: 'Roadmap' });
  }
};

/** A search that finds nothing: what was asked and the way out. */
export const stateNoMatches: Story = {
  parameters: { app: { url: '/roadmap?q=zzz-nothing' } },
  play: async ({ canvas }) => {
    await canvas.findByTestId('clear-search', {}, LAZY);
  }
};

/** Every row opens the detail beside the list: a line, then a leaf of a feature unfolded with its toggle. */
export const interactionOpen: Story = {
  play: async ({ canvas }) => {
    const line = items.find((r) => r.id === 'demo-m001')!;
    const feature = items.find((r) => r.id === 'demo-f004')!;
    const leaf = items.find((r) => r.id === 'demo-t007')!;
    const grid = await canvas.findByRole('treegrid', { name: 'Roadmap' }, LAZY);
    await userEvent.click(within(grid).getByTitle(line.title));
    await screen.findByRole('dialog', { name: line.title }, LAZY);
    await userEvent.click(within(grid).getByRole('button', { name: `Expand ${feature.title}` }));
    await userEvent.click(await within(grid).findByTitle(leaf.title));
    await screen.findByRole('dialog', { name: leaf.title }, LAZY);
  }
};
