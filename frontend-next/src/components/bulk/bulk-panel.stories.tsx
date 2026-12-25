import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { BulkPanel } from './bulk-panel';

const titles: Record<string, string> = { 'demo-t010': 'Render the token table', 'demo-t013': 'Group the facets' };

const meta = {
  title: 'Molecules/BulkPanel',
  component: BulkPanel,
  parameters: { layout: 'padded' },
  args: {
    count: 2,
    reason: null,
    busy: false,
    onClear: fn(),
    onUndo: fn(),
    outcome: null,
    titleOf: (id: string) => titles[id] ?? '',
    onAgain: fn(),
    onDismiss: fn(),
    menus: ['Status', 'Type', 'Priority'].map((name) => (
      <Button key={name} appearance="outline" size="small">
        {name}
      </Button>
    ))
  },
  // The bar fills the room of the toolbar row it covers; the story gives it that room.
  decorators: [
    (Story, { parameters }) => (
      <div className="relative h-(--control-height)" style={{ width: parameters.width ?? '100%' }}>
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof BulkPanel>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The count, Clear, Undo of the last change and the menus. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('2 selected')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    await expect(args.onClear).toHaveBeenCalled();
  }
};

/** A change that was written, also the new parent it created. */
export const stateDone: Story = {
  args: { outcome: { kind: 'done', count: 2, created: { id: 'demo-n001', title: 'Release notes' } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('Changed 2 items');
    // The note on the new parent lies over the list until it is dismissed; the line stays.
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }));
    await expect(canvas.queryByText(/Release notes/)).toBeNull();
    await expect(canvas.getByRole('status')).toHaveTextContent('Changed 2 items');
  }
};

/** The server refused the change: nothing was written, each item is named with its reason, and a conflict offers "Apply again". */
export const stateRefused: Story = {
  args: {
    outcome: {
      kind: 'refused',
      again: true,
      failures: [
        { id: 'demo-t010', code: 'CONFLICT', message: 'The item changed on disk.' },
        { id: 'demo-t013', code: 'VALIDATION_ERROR', message: 'It would block its own parent.' }
      ]
    }
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent('Nothing was changed.');
    // A conflict reads as on the conflict banner of the drawer, whatever the server says.
    await expect(canvas.getAllByTestId('bulk-failure')[0]).toHaveTextContent('demo-t010 Render the token table: This item changed on disk since you opened it.');
    await userEvent.click(canvas.getByRole('button', { name: 'Apply again' }));
    await expect(args.onAgain).toHaveBeenCalled();
  }
};

/** A refusal that all items share is said once with their number; each item is still named. */
export const stateRefusedAlike: Story = {
  args: {
    outcome: {
      kind: 'undo-refused',
      failures: ['demo-t010', 'demo-t013'].map((id) => ({ id, code: 'CONFLICT', message: `etag mismatch: ${id}` }))
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('bulk-shared')).toHaveTextContent('Refused for these 2 items: This item changed on disk since you opened it.');
    await expect(canvas.getAllByTestId('bulk-failure').map((item) => item.textContent)).toEqual(['demo-t010 Render the token table', 'demo-t013 Group the facets']);
  }
};

/** An Undo that stopped midway counts what was undone. */
export const statePartialUndo: Story = {
  args: { outcome: { kind: 'partial', undo: true, changed: 1, notChanged: 1, stoppedAt: { id: 'demo-t013', code: 'FILE_ERROR', message: 'disk full' } } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent('Undone 1 item, then stopped. 1 item not undone.');
  }
};

/** With nothing checked the bar reads as the result only, and its button is "Close". */
export const stateNothingChecked: Story = {
  args: { count: 0, outcome: { kind: 'done', count: 2 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(/selected/)).toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Status' })).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Close' })).toBeVisible();
  }
};

/** While a write runs Clear and Undo wait for its answer. */
export const stateBusy: Story = {
  args: { busy: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const clear = canvas.getByRole('button', { name: 'Clear' });
    await expect(clear).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(clear);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(args.onClear).not.toHaveBeenCalled();
    await expect(args.onUndo).not.toHaveBeenCalled();
  }
};

/** A row too narrow for all menus folds the last ones into "More"; it stays one line. */
export const stateNarrow: Story = {
  parameters: { width: '24rem' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('button', { name: 'More' })).toBeVisible());
    await expect(canvas.queryByRole('button', { name: 'Priority' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'More' }));
    await expect(await screen.findByRole('button', { name: 'Priority' })).toBeVisible();
  }
};

/** A write that stopped midway: how many changed, where it stopped and how many did not. */
export const statePartial: Story = {
  args: { outcome: { kind: 'partial', changed: 1, notChanged: 2, stoppedAt: { id: 'demo-t010', code: 'FILE_ERROR', message: 'disk full' } } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent('Changed 1 item, then stopped. 2 items not changed.');
  }
};

/** Writes are off: the bar says why and Undo waits. */
export const stateOff: Story = {
  args: { reason: 'The server refuses changes.' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(args.onUndo).not.toHaveBeenCalled();
    await expect(canvas.getByText('The server refuses changes.')).toBeVisible();
  }
};

/** The host takes Undo away once it ran, as the bar does. */
function Undone(args: Parameters<typeof BulkPanel>[0]) {
  const [done, setDone] = useState(false);
  return <BulkPanel {...args} onUndo={done ? undefined : () => setDone(true)} />;
}

/** A control that goes with its press hands the focus to the count, never to the page. */
export const interactionUndo: Story = {
  render: Undone,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(canvas.getByText('2 selected')).toHaveFocus());
  }
};
