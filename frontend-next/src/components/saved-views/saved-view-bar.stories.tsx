import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { PageHeader } from '@/components/shell/page-header';
import { SavedViewBar } from './saved-view-bar';

const meta = {
  title: 'Molecules/SavedViewBar',
  component: SavedViewBar,
  parameters: { layout: 'padded' },
  args: { phone: false, changed: true, unsaved: false, pending: false, off: null, note: null, onSave: fn(), onName: fn(), onDiscard: fn() },
  // The bar stands in the title line: a part of a flex line that wraps.
  render: (args) => <PageHeader title="To review" keepTitle actions={<SavedViewBar {...args} />} />
} satisfies Meta<typeof SavedViewBar>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const varPhone: Story = { args: { phone: true }, globals: { viewport: { value: 'phone' } } };

export const stateUnchanged: Story = { args: { changed: false } };

export const stateNotSaved: Story = { args: { changed: false, unsaved: true } };

export const stateSaving: Story = { args: { pending: true } };

export const stateOff: Story = { args: { off: 'Changes are paused until the connection is back.' } };

export const stateWithNote: Story = { args: { note: '“on-hold” no longer exists and was taken out of this view. Save to repair it.' } };

export const interactionActions: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save as new view' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Discard' }));
    await expect(args.onSave).toHaveBeenCalledOnce();
    await expect(args.onName).toHaveBeenCalledOnce();
    await expect(args.onDiscard).toHaveBeenCalledOnce();
  }
};
