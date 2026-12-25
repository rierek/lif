import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { breakOperation } from '@/testing/fake-client';
import { items, workflow } from '@/testing/items';

// The route loads its body lazily: a story waits for the chunk.
const LAZY = { timeout: 10000 };
const archive = workflow.statuses.filter((s) => s.archive).map((s) => s.name);
const allDone = items.map((row) => ({ ...row, status: archive.includes(row.status) ? row.status : archive[0]! }));
// Nothing under way, nothing that waits: one item that is not ready.
const quiet = [{ ...items[0]!, id: 'demo-q001', type: workflow.createDefaults.type, status: workflow.statuses[2]!.name, parentId: null, blockingIds: [], blockedByIds: [], title: 'Think about the print layout' }];

// The withApp decorator (.storybook/preview.tsx) renders the real route, router and stores from `parameters.app`.
const meta = {
  title: 'Pages/Start',
  parameters: { app: { url: '/start', rows: items } }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

/** What is in progress, what is blocked and why, and what is ready to start. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const ready = await canvas.findByRole('grid', { name: 'Ready to start' }, LAZY);
    await expect(within(ready).getAllByRole('row')[0]).toHaveTextContent('next');
    await expect(canvas.getByRole('heading', { level: 1, name: 'Start' })).toBeInTheDocument();
    await expect(canvas.getByRole('grid', { name: 'In progress' })).toBeInTheDocument();
    await expect(await canvas.findByRole('grid', { name: 'Containers in progress' })).toBeInTheDocument();
    await expect((await canvas.findAllByTestId('cause-row')).length).toBeGreaterThan(0);
  }
};

/** A phone: one column, the bottom tabs, the same rows and limits. */
export const varPhone: Story = {
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('grid', { name: 'Ready to start' }, LAZY)).toBeInTheDocument();
  }
};

/** The server has not answered yet: after a second the sections that wait for it say what loads. */
export const stateLoading: Story = {
  beforeEach: () => {
    breakOperation('ItemIdsChanged');
    breakOperation('BlockedCauses');
  },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { level: 2, name: /^Blocked/ }, LAZY);
    await waitFor(() => expect(canvas.getAllByRole('status').filter((status) => status.textContent?.startsWith('Loading '))).toHaveLength(2), { timeout: 3000 });
  }
};

const firstVisit = () => Object.keys(localStorage).forEach((key) => key.startsWith('lif.start:') && localStorage.removeItem(key));

/** This browser has not shown Start before: the section says so and shows the latest changes. */
export const stateFirstVisit: Story = {
  beforeEach: firstVisit,
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 2, name: /^Latest changes/ }, LAZY)).toBeInTheDocument();
    await expect(canvas.getByText(/has not shown Start before/)).toBeInTheDocument();
  }
};

/** A project without items: how to create the first one. */
export const stateEmptyStore: Story = {
  parameters: { app: { url: '/start', rows: [] } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: 'No items yet' }, LAZY)).toBeInTheDocument();
  }
};

/** Every item is finished. */
export const stateAllDone: Story = {
  parameters: { app: { url: '/start', rows: allDone } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: 'Everything is done' }, LAZY)).toBeInTheDocument();
    await expect(canvas.getByText(`All ${allDone.length} items are finished.`)).toBeInTheDocument();
  }
};

/** Each section says in one line that it holds nothing. */
export const stateSectionsEmpty: Story = {
  parameters: { app: { url: '/start', rows: quiet } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Nothing is in progress.', {}, LAZY)).toBeInTheDocument();
    await expect(await canvas.findByText('Nothing is blocked.')).toBeInTheDocument();
    await expect(await canvas.findByText('Nothing is ready to start.')).toBeInTheDocument();
  }
};

/** The server refuses the question for the blocked items: what failed, without the server's text, and a way to ask again. */
export const stateBlockersRefused: Story = {
  beforeEach: () => breakOperation('BlockedCauses', 'the store is being checked'),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('alert', {}, LAZY)).toHaveTextContent('The blocked items could not be loaded.');
    await expect(canvas.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  }
};

/** An item open beside Start: the drawer of the Items page. */
export const stateItemPreview: Story = {
  parameters: { app: { url: '/start?item=demo-t007', rows: items } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('dialog', {}, LAZY)).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { level: 1, name: 'Start', hidden: true })).toBeInTheDocument();
  }
};

/** The keys of Start: the arrows move over the rows of all sections, each section is one tab stop. */
export const interactionKeys: Story = {
  beforeEach: firstVisit,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('grid', { name: 'Ready to start' }, LAZY);
    await canvas.findAllByTestId('cause-row');
    await canvas.findByRole('grid', { name: 'Changed' });
    const rows = () => [...canvasElement.querySelectorAll<HTMLElement>('[data-start-view] [role="row"]')];
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-start-section] [role="row"][tabindex="0"]')).toHaveLength(4));
    rows()[0]!.focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(rows()[1]).toHaveFocus();
    await userEvent.keyboard('{End}');
    await expect(rows().at(-1)).toHaveFocus();
    await userEvent.keyboard('{Home}');
    await expect(rows()[0]).toHaveFocus();
  }
};
