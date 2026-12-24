import type { Meta, StoryObj } from '@storybook/react-vite';
import { Provider } from 'urql';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { BulkStage, PARTIAL, REFUSED } from './bulk-drafts';

// Four questions about changing many items at once (beans-d3bc, package D; desktop only): the boxes, the bar, its menus and the result.
// Every canvas is the same list of eleven items grouped by status. A change is pretended: it sets the result line and writes nothing.

const meta = {
  title: 'Drafts/BulkEdit',
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;
const TWO = ['demo-t007', 'demo-b008'];

/** Today: the list has no boxes; there is no way to pick several items. */
export const BoxesToday: Story = { render: () => <BulkStage boxes="none" /> };

/** A: a box on every row, a box on every group line and "Select all" above the list, always there. */
export const BoxesAlways: Story = { render: () => <BulkStage boxes="always" start={TWO} /> };

/** B: no box until the pointer or the keyboard reaches a row; once one item is checked every box shows. */
export const BoxesHover: Story = { render: () => <BulkStage boxes="hover" /> };

/** A: the bar stands above the list and moves the list down while items are checked. */
export const BarAbove: Story = { render: () => <BulkStage boxes="always" bar="above" start={TWO} /> };

/** B: the bar floats at the foot of the list and covers no row of the top. */
export const BarFloating: Story = { render: () => <BulkStage boxes="always" bar="floating" start={TWO} /> };

/** The menus of the bar: Status, Type and Priority open a list of values; Tags, Parent, Blocked by and Blocking open a search with what to add or remove. */
export const MenusProposal: Story = { render: () => <BulkStage boxes="always" start={['demo-t007', 'demo-b008', 'demo-t009']} /> };

/** The result of a change: how many items changed and a way back with Undo. */
export const ReportDone: Story = { render: () => <BulkStage boxes="always" start={TWO} report={{ kind: 'done', count: 2 }} /> };

/** The result when the server refuses the change: nothing changed, each item with its reason, a way to apply again. */
export const ReportRefused: Story = { render: () => <BulkStage boxes="always" start={TWO} report={REFUSED} /> };

/** The result when the change stopped half way: how many changed, which item stopped it. */
export const ReportPartial: Story = { render: () => <BulkStage boxes="always" start={TWO} report={PARTIAL} /> };

/** A box on a group line checks its items; the bar names the count; Clear unchecks them. */
export const interactionGroupBox: Story = {
  render: () => <BulkStage boxes="always" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const groups = await canvas.findAllByRole('checkbox', { name: /^Select all .+/ });
    await userEvent.click(groups.find((box) => box.getAttribute('aria-label') !== 'Select all')!);
    await waitFor(() => expect(canvas.getByText(/ selected$/)).toBeVisible());
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(canvas.queryByText(/ selected$/)).toBeNull());
  }
};

/** The Parent menu searches the parents and offers to create a new one for a name that does not exist. */
export const interactionParentCreate: Story = {
  render: () => <BulkStage boxes="always" start={TWO} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /^Parent/ }));
    const field = await within(document.body).findByRole('combobox', { name: 'Parent of the checked items' });
    await userEvent.type(field, 'Brand new');
    await expect(await within(document.body).findByRole('option', { name: /Create “Brand new”/ })).toBeVisible();
  }
};

/** The Tags menu adds a tag by typing and lists the tags on the checked items with a count. */
export const interactionTagsMenu: Story = {
  render: () => <BulkStage boxes="always" start={TWO} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /^Tags/ }));
    const body = within(document.body);
    await expect(await body.findByRole('combobox', { name: 'Add a tag to the checked items' })).toBeVisible();
    await expect(body.getByText('Remove a tag')).toBeVisible();
  }
};

/** A change from a menu sets the result line and offers Undo; Undo says what it undid. */
export const interactionUndo: Story = {
  render: () => <BulkStage boxes="always" start={TWO} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^Status/ }));
    const values = await within(document.body).findAllByRole('menuitem');
    await userEvent.click(values[0]!);
    await expect(await canvas.findByText('Changed 2 items')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(await canvas.findByText('Undone 2 items')).toBeVisible();
  }
};
