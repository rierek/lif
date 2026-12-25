import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { Provider } from 'urql';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { client, connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { RelationField } from './relation-field';
import type { RelationEntry } from './relation-model';

const entry = (id: string): RelationEntry => ({ id, title: items.find((row) => row.id === id)!.title });
const stored = [entry('demo-t010'), entry('demo-t007')];

/** The field with a draft of its own: ✕ marks a stored link as removed and drops an added one, a pick or Undo brings it in. */
function Host({ value, onAdd, onRemove, ...props }: ComponentProps<typeof RelationField>) {
  const [entries, setEntries] = useState(value);
  return (
    <div className="w-80 max-w-full">
      <RelationField
        {...props}
        value={entries}
        onAdd={(id) => {
          onAdd(id);
          setEntries((list) => (list!.some((one) => one.id === id) ? list!.map((one) => (one.id === id ? entry(id) : one)) : [...list!, entry(id)]));
        }}
        onRemove={(id) => {
          onRemove(id);
          setEntries((list) =>
            list!.flatMap((one) => {
              if (one.id !== id) return [one];
              return value!.some((kept) => kept.id === id) ? [{ ...one, removed: true }] : [];
            })
          );
        }}
      />
    </div>
  );
}

const meta = {
  title: 'Molecules/RelationField',
  component: RelationField,
  parameters: { layout: 'padded' },
  args: { label: 'Blocked by', value: stored, item: 'demo-t009', onAdd: fn(), onRemove: fn(), disabled: false },
  render: (args) => <Host {...args} />,
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  // The picker asks the fake server for the items and reads the rows from the live store.
  beforeEach: () => {
    reset(items);
    connection.frame(true);
    const stop = startLiveStore();
    return () => {
      stop();
      connection.lost();
    };
  }
} satisfies Meta<typeof RelationField>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Two links, each with its ✕, and "Add". */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('list', { name: 'Blocked by' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: `Remove link to ${stored[0]!.title}` })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Add to Blocked by' })).toBeEnabled();
  }
};

/** No link: "Add" alone. */
export const varEmpty: Story = {
  args: { value: [], label: 'Blocking' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('list')).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Add to Blocking' })).toBeVisible();
  }
};

/** A link Save removes: it stays with Undo until then. */
export const stateLinkRemoved: Story = {
  args: { value: [{ ...stored[0]!, removed: true }, stored[1]!] },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Removed when you save.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: `Keep link to ${stored[0]!.title}` }));
    await expect(args.onAdd).toHaveBeenCalledWith(stored[0]!.id);
  }
};

/** The server refused a link: its message stands under the list, the entries stay. */
export const stateRefused: Story = {
  args: { error: 'adding blocked-by relationship would create cycle: [demo-t009 demo-t010 demo-t009]' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/would create cycle/)).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Add to Blocked by' })).toHaveAccessibleDescription(/would create cycle/);
  }
};

/** A conflict, a paused connection or a save that runs: the buttons are off. */
export const stateOff: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Add to Blocked by' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: `Remove link to ${stored[1]!.title}` })).toBeDisabled();
  }
};

/** The stored links have not loaded yet. */
export const stateLoading: Story = {
  args: { value: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Loading')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Add to Blocked by' })).toBeDisabled();
  }
};

/** By keyboard: ✕ leaves the focus on Undo, Undo on ✕; "Add" opens the search, a pick or Escape gives the focus back to "Add". */
export const interactionKeys: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: `Remove link to ${stored[0]!.title}` }).focus();
    await userEvent.keyboard('{Enter}');
    const undo = canvas.getByRole('button', { name: `Keep link to ${stored[0]!.title}` });
    await waitFor(() => expect(undo).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('button', { name: `Remove link to ${stored[0]!.title}` })).toHaveFocus());

    const add = () => canvas.getByRole('button', { name: 'Add to Blocked by' });
    add().focus();
    await userEvent.keyboard('{Enter}');
    const input = canvas.getByRole('combobox', { name: 'Add to Blocked by' });
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.type(input, 'Group the facets');
    await screen.findByRole('option', { name: /Group the facets/ }, { timeout: 10000 });
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(args.onAdd).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(add()).toHaveFocus());

    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('combobox', { name: 'Add to Blocked by' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(add()).toHaveFocus());
  }
};
