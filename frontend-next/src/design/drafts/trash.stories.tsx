import type { Meta, StoryObj } from '@storybook/react-vite';
import { Provider } from 'urql';
import { expect, userEvent, within } from 'storybook/test';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { TrashStage, UndoStage } from './trash-drafts';

// Two questions about the trash (beans-d3bc, package D): where a person finds deleted items, and how the message after a delete looks.
// The deleted items are samples; Restore, Empty trash and Undo change the story only.

const meta = {
  title: 'Drafts/Trash',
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

/** A: Trash is a place of its own in the navigation, with its own page. */
export const PlacePage: Story = { render: () => <TrashStage place="page" /> };

/** B: no new place; the view switch of the Items page gets a third view, Trash. */
export const PlaceView: Story = { render: () => <TrashStage place="view" /> };

/** A: the message stands in a corner at the foot of the page and goes by itself after a while. */
export const UndoToast: Story = { render: () => <UndoStage look="toast" /> };

/** B: the message is a bar above the list and stays until a person closes it. */
export const UndoBar: Story = { render: () => <UndoStage look="bar" /> };

/** Restore takes the item out of the trash list. */
export const interactionRestore: Story = {
  render: () => <TrashStage place="page" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const buttons = await canvas.findAllByRole('button', { name: /^Restore / });
    const before = buttons.length;
    await userEvent.click(buttons[0]!);
    await expect(canvas.getAllByRole('button', { name: /^Restore / })).toHaveLength(before - 1);
  }
};

/** Undo after a delete brings the item back and says so. */
export const interactionUndo: Story = {
  render: () => <UndoStage look="bar" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Undo' }));
    await expect(await canvas.findByText(/^Restored/)).toBeVisible();
  }
};
