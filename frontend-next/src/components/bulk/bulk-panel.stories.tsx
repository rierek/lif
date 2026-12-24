import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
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
    children: (
      <Button appearance="outline" size="small">
        Status
      </Button>
    )
  }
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
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent('Changed 2 items');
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
    await userEvent.click(canvas.getByRole('button', { name: 'Apply again' }));
    await expect(args.onAgain).toHaveBeenCalled();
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

/** A button that goes with its press hands the focus to the count. */
export const interactionUndo: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(args.onUndo).toHaveBeenCalled();
    await expect(canvas.getByText('2 selected')).toHaveFocus();
  }
};
