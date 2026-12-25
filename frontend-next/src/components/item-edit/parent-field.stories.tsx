import type { Meta, StoryObj } from '@storybook/react-vite';
import { Provider } from 'urql';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { client, connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ParentField } from './parent-field';

const parent = items.find((row) => row.id === 'demo-f004')!;

const meta = {
  title: 'Molecules/ParentField',
  component: ParentField,
  parameters: { layout: 'padded' },
  args: { parent: { id: parent.id, title: parent.title }, parentFor: { items: 'demo-t007' }, onPick: fn(), onRemove: fn(), onCreate: fn(), disabled: false },
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  // The picker asks the fake server for the eligible items and reads the rows from the live store.
  beforeEach: () => {
    reset(items);
    connection.frame(true);
    const stop = startLiveStore();
    return () => {
      stop();
      connection.lost();
    };
  }
} satisfies Meta<typeof ParentField>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The parent with its ID, Change and Remove. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('parent-field')).toHaveTextContent(parent.title);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove parent' }));
    await expect(args.onRemove).toHaveBeenCalled();
  }
};

/** No parent: "No parent" and Set parent. */
export const varNoParent: Story = {
  args: { parent: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('No parent')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Set parent' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Remove parent' })).toBeNull();
  }
};

/** A new parent the form creates on Save. */
export const varNewParent: Story = {
  args: { parent: { title: 'Drawer polish', newType: items.find((row) => row.id === 'demo-e002')!.type } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('parent-field')).toHaveTextContent('created on Save');
  }
};

/** Change turns the row into a search over the eligible items; a pick sets it, Escape with the list closed turns the row back with the focus on Change. */
export const interactionChangeParent: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Change parent' }));
    const input = canvas.getByRole('combobox', { name: 'Find parent' });
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.type(input, 'Items page');
    const option = await screen.findByRole('option', { name: /Items page/ }, { timeout: 10000 });
    await userEvent.click(option);
    await expect(args.onPick).toHaveBeenCalled();
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Change parent' })).toHaveFocus());
    await userEvent.click(canvas.getByRole('button', { name: 'Change parent' }));
    await waitFor(() => expect(canvas.getByRole('combobox', { name: 'Find parent' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Change parent' })).toHaveFocus());
  }
};
